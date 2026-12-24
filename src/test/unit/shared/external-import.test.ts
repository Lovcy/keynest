import { describe, expect, it } from 'vitest'
import {
  EXTERNAL_IMPORT_FALLBACK_NAME,
  buildExternalImportPayload,
  parseExternalImport
} from '../../../shared/import/external-import'

const CHROME_HEADER = 'name,url,username,password,note'
const FIREFOX_HEADER =
  'url,username,password,httpRealm,formActionOrigin,guid,timeCreated,timeLastUsed,timePasswordChanged'

function parse(text: string, limits?: { maxBytes?: number; maxRows?: number }) {
  return parseExternalImport({ text, byteLength: Buffer.byteLength(text), limits })
}

describe('parseExternalImport', () => {
  it('识别 Chrome/Edge 导出的列', () => {
    const result = parse(`${CHROME_HEADER}\n示例站点,https://example.com,alice,secret,工作账号`)
    expect(result.status).toBe('ok')
    expect(result.rows).toEqual([
      {
        name: '示例站点',
        url: 'https://example.com',
        username: 'alice',
        password: 'secret',
        notes: '工作账号',
        folder: null
      }
    ])
    expect(result.failures).toEqual([])
  })

  it('识别 Firefox 导出的列并忽略附加列', () => {
    const result = parse(`${FIREFOX_HEADER}\nhttps://example.com,alice,secret,,,,,,`)
    expect(result.status).toBe('ok')
    expect(result.rows).toEqual([
      {
        name: 'example.com',
        url: 'https://example.com',
        username: 'alice',
        password: 'secret',
        notes: '',
        folder: null
      }
    ])
  })

  it('列名大小写与首尾空白不影响映射', () => {
    const result = parse(' Name , URL ,Username,Password \n示例,https://example.com,alice,secret')
    expect(result.status).toBe('ok')
    expect(result.rows[0]).toMatchObject({ name: '示例', url: 'https://example.com' })
  })

  it('未知列被忽略', () => {
    const result = parse(
      `${CHROME_HEADER},extra1,extra2\n示例,https://example.com,alice,secret,,x,y`
    )
    expect(result.status).toBe('ok')
    expect(result.rows).toHaveLength(1)
  })

  it('缺少 url 列判定为不支持的格式', () => {
    const result = parse('name,username,password\n示例,alice,secret')
    expect(result).toMatchObject({ status: 'error', code: 'E_IMPORT_UNSUPPORTED_FORMAT' })
  })

  it('缺少 username 列判定为不支持的格式', () => {
    const result = parse('name,url,password\n示例,https://example.com,secret')
    expect(result).toMatchObject({ status: 'error', code: 'E_IMPORT_UNSUPPORTED_FORMAT' })
  })

  it('缺少 password 列判定为不支持的格式', () => {
    const result = parse('name,url,username\n示例,https://example.com,alice')
    expect(result).toMatchObject({ status: 'error', code: 'E_IMPORT_UNSUPPORTED_FORMAT' })
  })

  it('空文件返回没有可导入数据', () => {
    expect(parse('')).toMatchObject({ status: 'error', code: 'E_IMPORT_EMPTY' })
  })

  it('只有表头返回没有可导入数据', () => {
    expect(parse(CHROME_HEADER)).toMatchObject({ status: 'error', code: 'E_IMPORT_EMPTY' })
  })

  it('字段数与表头不符的行报错，其余行正常导入', () => {
    const result = parse(`${CHROME_HEADER}\n示例,https://example.com,alice,secret,\n坏行,只有,三列`)
    expect(result.status).toBe('ok')
    expect(result.rows).toHaveLength(1)
    expect(result.failures).toEqual([{ line: 3, reason: 'E_IMPORT_ROW_FIELDS' }])
  })

  it('引号损坏的行报错，其余行正常导入', () => {
    const result = parse(
      `${CHROME_HEADER}\n示例,https://example.com,alice,secret,\n"坏行,https://x.test,a,b,`
    )
    expect(result.status).toBe('ok')
    expect(result.rows).toHaveLength(1)
    expect(result.failures).toEqual([{ line: 3, reason: 'E_IMPORT_ROW_MALFORMED' }])
  })

  it('网址、用户名与密码都为空的行报错', () => {
    const result = parse(
      `${CHROME_HEADER}\n只有备注,,,,备注内容\n示例,https://example.com,alice,secret,`
    )
    expect(result.status).toBe('ok')
    expect(result.rows).toHaveLength(1)
    expect(result.failures).toEqual([{ line: 2, reason: 'E_IMPORT_ROW_MISSING' }])
  })

  it('全部行失败时返回没有可导入数据并保留失败清单', () => {
    const result = parse(`${CHROME_HEADER}\n坏行,只有,三列`)
    expect(result).toMatchObject({ status: 'error', code: 'E_IMPORT_EMPTY' })
    expect(result.failures).toEqual([{ line: 2, reason: 'E_IMPORT_ROW_FIELDS' }])
  })

  it('名称缺失时由网址 host 推导', () => {
    const result = parse(`${FIREFOX_HEADER}\nhttps://www.example.com/login,alice,secret,,,,,,`)
    expect(result.rows[0]?.name).toBe('www.example.com')
  })

  it('名称与网址都为空时使用固定名称', () => {
    const result = parse('name,url,username,password\n,,alice,secret')
    expect(result.rows[0]?.name).toBe(EXTERNAL_IMPORT_FALLBACK_NAME)
  })

  it('空网址合法且不伪造值', () => {
    const result = parse('name,url,username,password\n示例,,alice,secret')
    expect(result.rows[0]).toMatchObject({ url: '', username: 'alice' })
  })

  it('密码前导零与首尾空格按原样保留', () => {
    const result = parse('name,url,username,password\n示例,https://example.com,alice, 001234 ')
    expect(result.rows[0]?.password).toBe(' 001234 ')
  })

  it('空密码保留为空字符串', () => {
    const result = parse('name,url,username,password\n示例,https://example.com,alice,')
    expect(result.rows[0]?.password).toBe('')
  })

  it('超过大小上限返回文件过大', () => {
    const result = parseExternalImport({
      text: `${CHROME_HEADER}\n示例,https://example.com,alice,secret,`,
      byteLength: 999,
      limits: { maxBytes: 10 }
    })
    expect(result).toMatchObject({ status: 'error', code: 'E_IMPORT_FILE_TOO_LARGE' })
  })

  it('超过行数上限返回行数过多', () => {
    const result = parse(
      `${CHROME_HEADER}\n示例,https://example.com,alice,secret,\n第二个,https://b.test,bob,pw,`,
      { maxRows: 1 }
    )
    expect(result).toMatchObject({ status: 'error', code: 'E_IMPORT_TOO_MANY_ROWS' })
  })
})

describe('buildExternalImportPayload', () => {
  const now = '2026-12-24T00:00:00.000Z'
  let sequence = 0
  const newId = (): string => `id-${(sequence += 1)}`

  it('每条凭据生成一个默认账号项', () => {
    const payload = buildExternalImportPayload(
      [
        {
          name: '示例站点',
          url: 'https://example.com',
          username: 'alice',
          password: 'secret',
          notes: '备注',
          folder: null
        }
      ],
      { newId, now, vaultName: '导入' }
    )

    expect(payload.credentials).toHaveLength(1)
    expect(payload.credentials[0]).toMatchObject({
      name: '示例站点',
      type: 'website',
      url: 'https://example.com',
      notes: '备注',
      categoryId: null
    })
    expect(payload.credentials[0]?.items).toHaveLength(1)
    expect(payload.credentials[0]?.items[0]).toMatchObject({
      username: 'alice',
      password: 'secret',
      isDefault: true,
      name: ''
    })
  })

  it('凭据类型恒为 website，不因密码像卡号而改变', () => {
    const payload = buildExternalImportPayload(
      [
        {
          name: '示例',
          url: 'https://example.com',
          username: 'alice',
          password: '4111111111111111',
          notes: '',
          folder: null
        }
      ],
      { newId, now, vaultName: '导入' }
    )
    expect(payload.credentials[0]?.type).toBe('website')
  })

  it('同名文件夹复用同一个分类', () => {
    const payload = buildExternalImportPayload(
      [
        {
          name: 'A',
          url: 'https://a.test',
          username: 'a',
          password: 'a',
          notes: '',
          folder: '工作'
        },
        {
          name: 'B',
          url: 'https://b.test',
          username: 'b',
          password: 'b',
          notes: '',
          folder: ' 工作 '
        }
      ],
      { newId, now, vaultName: '导入' }
    )

    expect(payload.categories).toHaveLength(1)
    expect(payload.credentials[0]?.categoryId).toBe(payload.categories[0]?.id)
    expect(payload.credentials[1]?.categoryId).toBe(payload.categories[0]?.id)
  })

  it('没有文件夹列的行不产生分类', () => {
    const payload = buildExternalImportPayload(
      [
        {
          name: 'A',
          url: 'https://a.test',
          username: 'a',
          password: 'a',
          notes: '',
          folder: null
        }
      ],
      { newId, now, vaultName: '导入' }
    )
    expect(payload.categories).toEqual([])
    expect(payload.credentials[0]?.categoryId).toBeNull()
  })
})
