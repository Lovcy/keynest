import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createSafetyBackup, refreshFallbackBackup } from '../../../main/services/backups'

let directory: string
let vaultPath: string

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'keynest-backups-'))
  vaultPath = join(directory, 'mine.vault')
  await fs.writeFile(vaultPath, Buffer.from('encrypted-vault-bytes'))
})

afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true })
})

function backupNames(): Promise<string[]> {
  return fs.readdir(directory).then((entries) => entries.filter((name) => name.includes('.pre-')))
}

describe('createSafetyBackup', () => {
  it('复制当前文件并只保留最近三份', async () => {
    const base = new Date(2026, 11, 19, 10, 0, 0, 0)
    for (let index = 0; index < 4; index += 1) {
      const now = new Date(base.getTime() + index * 1000)
      await createSafetyBackup(vaultPath, 'pre-import', now)
    }

    const names = await backupNames()
    expect(names).toHaveLength(3)
    expect(names.sort()).toEqual([
      'mine.pre-import-20261219100001000.vault',
      'mine.pre-import-20261219100002000.vault',
      'mine.pre-import-20261219100003000.vault'
    ])
    const content = await fs.readFile(join(directory, names[0]))
    expect(content.toString()).toBe('encrypted-vault-bytes')
  })

  it('pre-rekey 与 pre-import 各自独立保留', async () => {
    await createSafetyBackup(vaultPath, 'pre-import')
    await createSafetyBackup(vaultPath, 'pre-rekey')
    const names = await backupNames()
    expect(names.some((name) => name.includes('.pre-import-'))).toBe(true)
    expect(names.some((name) => name.includes('.pre-rekey-'))).toBe(true)
  })

  it('pre-migration 备份独立保留最近三份', async () => {
    const base = new Date(2026, 11, 20, 9, 0, 0, 0)
    for (let index = 0; index < 4; index += 1) {
      const now = new Date(base.getTime() + index * 1000)
      await createSafetyBackup(vaultPath, 'pre-migration', now)
    }

    const names = (await backupNames()).filter((name) => name.includes('.pre-migration-'))
    expect(names.sort()).toEqual([
      'mine.pre-migration-20261220090001000.vault',
      'mine.pre-migration-20261220090002000.vault',
      'mine.pre-migration-20261220090003000.vault'
    ])
  })

  it('源文件缺失时返回 E_SAVE_FAILED', async () => {
    await expect(
      createSafetyBackup(join(directory, 'missing.vault'), 'pre-import')
    ).rejects.toMatchObject({ code: 'E_SAVE_FAILED' })
  })
})

describe('refreshFallbackBackup', () => {
  it('缺失时创建 .bak', async () => {
    const path = await refreshFallbackBackup(vaultPath)
    expect(path).toBe(`${vaultPath}.bak`)
    const content = await fs.readFile(`${vaultPath}.bak`)
    expect(content.toString()).toBe('encrypted-vault-bytes')
  })

  it('24 小时内不重复刷新，过期后刷新', async () => {
    const now = Date.now()
    await refreshFallbackBackup(vaultPath, now)
    expect(await refreshFallbackBackup(vaultPath, now + 60_000)).toBeNull()

    const old = new Date(now - 48 * 60 * 60 * 1000)
    await fs.utimes(`${vaultPath}.bak`, old, old)
    expect(await refreshFallbackBackup(vaultPath, now)).toBe(`${vaultPath}.bak`)
  })

  it('源文件缺失时不创建备份', async () => {
    await expect(refreshFallbackBackup(join(directory, 'missing.vault'))).rejects.toMatchObject({
      code: 'E_SAVE_FAILED'
    })
  })
})
