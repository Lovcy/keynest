import { promises as fs } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildExternalImportPayload,
  parseExternalImport
} from '../../../shared/import/external-import'

const SAMPLES = resolve(process.cwd(), 'src/test/fixtures/import')

async function read(name: string): Promise<string> {
  return fs.readFile(join(SAMPLES, name), 'utf8')
}

function parse(text: string) {
  return parseExternalImport({ text, byteLength: Buffer.byteLength(text, 'utf8') })
}

const FILES = [
  'chrome-export.csv',
  'firefox-export.csv',
  'bitwarden-export.csv',
  'onepassword-export.csv',
  'lastpass-export.csv',
  'keepass-export.csv'
]

describe('样本文件', () => {
  for (const file of FILES) {
    it(`${file} 可解析且字段数与表头一致`, async () => {
      const result = parse(await read(file))
      expect(result.status, `${file}: ${JSON.stringify(result)}`).toBe('ok')
      expect(result.failures, `${file} 不应有失败行`).toEqual([])
      expect(result.rows.length).toBeGreaterThan(0)
      for (const row of result.rows) {
        expect(row.password).not.toBe('')
      }
    })
  }

  it('各来源识别结果符合预期', async () => {
    const expected: Record<string, string> = {
      'chrome-export.csv': 'chrome',
      'firefox-export.csv': 'firefox',
      'bitwarden-export.csv': 'bitwarden',
      'onepassword-export.csv': 'onepassword',
      'lastpass-export.csv': 'lastpass',
      'keepass-export.csv': 'keepass'
    }
    for (const [file, source] of Object.entries(expected)) {
      const result = parse(await read(file))
      expect(result).toMatchObject({ status: 'ok', source })
    }
  })

  it('前导零密码原样保留', async () => {
    for (const file of FILES) {
      const result = parse(await read(file))
      if (result.status !== 'ok') continue
      const zeros = result.rows.filter((row) => row.password === '001234')
      expect(zeros.length, `${file} 应至少有一行 001234`).toBeGreaterThan(0)
    }
  })

  it('含逗号与双引号的字段完整还原', async () => {
    const result = parse(await read('chrome-export.csv'))
    if (result.status !== 'ok') throw new Error('parse failed')
    const quoted = result.rows.find((row) => row.name === '示例带引号')
    expect(quoted?.username).toBe('user "quoted"')
    expect(quoted?.notes).toBe('备注里有 "双引号"')
    const comma = result.rows.find((row) => row.name === '示例银行')
    expect(comma?.password).toBe('Bank-Secret-002, 含逗号的备注')
  })

  it('空网址凭据存在且 url 为空字符串', async () => {
    for (const file of FILES) {
      const result = parse(await read(file))
      if (result.status !== 'ok') continue
      const noUrl = result.rows.find((row) => row.url === '')
      expect(noUrl, `${file} 应有一行空网址`).toBeTruthy()
    }
  })

  it('Bitwarden 的 card 行按 website 导入', async () => {
    const result = parse(await read('bitwarden-export.csv'))
    if (result.status !== 'ok') throw new Error('parse failed')
    const card = result.rows.find((row) => row.name === '示例银行卡')
    expect(card).toBeTruthy()
    const payload = buildExternalImportPayload(result.rows, {
      newId: (() => {
        let n = 0
        return () => `id-${(n += 1)}`
      })(),
      now: '2026-12-28T00:00:00.000Z',
      vaultName: '导入'
    })
    expect(payload.credentials.find((c) => c.name === '示例银行卡')?.type).toBe('website')
  })

  it('标签与收藏按预期生成', async () => {
    const result = parse(await read('bitwarden-export.csv'))
    if (result.status !== 'ok') throw new Error('parse failed')
    const payload = buildExternalImportPayload(result.rows, {
      newId: (() => {
        let n = 0
        return () => `id-${(n += 1)}`
      })(),
      now: '2026-12-28T00:00:00.000Z',
      vaultName: '导入'
    })
    expect(payload.tags.map((tag) => tag.name).sort()).toEqual(['工作', '生活'])
    expect(payload.credentials.filter((c) => c.favorite)).toHaveLength(2)
  })

  it('1Password 的 Tags 按单个标签处理', async () => {
    const result = parse(await read('onepassword-export.csv'))
    if (result.status !== 'ok') throw new Error('parse failed')
    const payload = buildExternalImportPayload(result.rows, {
      newId: (() => {
        let n = 0
        return () => `id-${(n += 1)}`
      })(),
      now: '2026-12-28T00:00:00.000Z',
      vaultName: '导入'
    })
    expect(payload.tags.map((tag) => tag.name).sort()).toEqual(['工作', '工作;财务', '生活'])
  })

  it('malformed-rows.csv 报告 3 行失败且成功行可导入', async () => {
    const result = parse(await read('malformed-rows.csv'))
    expect(result.status).toBe('ok')
    if (result.status !== 'ok') return
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]?.name).toBe('正常行')
    expect(result.failures).toHaveLength(3)
    expect(result.failures.map((f) => f.reason).sort()).toEqual([
      'E_IMPORT_ROW_FIELDS',
      'E_IMPORT_ROW_MALFORMED',
      'E_IMPORT_ROW_MISSING'
    ])
  })
})
