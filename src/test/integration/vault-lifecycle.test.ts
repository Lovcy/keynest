import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { VaultPayload } from '@shared/types/vault'
import { SessionService } from '../../main/services/session'
import { openVaultHeader } from '../../main/services/vault-file'

const FAST_KDF = { n: 16384, r: 8, p: 1 }
const PASSWORD = 'correct horse battery staple'
const NAME = '测试密码库'
const RENAMED = '改名后的密码库'

let directory: string
let vaultPath: string
let sessions: SessionService[]

async function createSession(): Promise<SessionService> {
  const session = new SessionService({
    appVersion: '0.1.0-test',
    kdf: FAST_KDF,
    autoLockCheckIntervalMs: 1_000,
    lockWaitMs: 50
  })
  sessions.push(session)
  return session
}

function renamePayload(payload: VaultPayload, name: string, revision: number): VaultPayload {
  return {
    ...payload,
    vault: { ...payload.vault, name, revision, updatedAt: new Date().toISOString() }
  }
}

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'password-workbench-integration-'))
  vaultPath = join(directory, 'test.vault')
  sessions = []
})

afterEach(async () => {
  for (const session of sessions) session.dispose()
  await fs.rm(directory, { recursive: true, force: true })
})

describe('密码库完整生命周期', () => {
  it('创建 → 保存 → 关闭 → 重开 → 解锁 → 数据一致 → 锁定后拒绝保存', async () => {
    const first = await createSession()
    first.bootstrap()
    const created = await first.create({
      path: vaultPath,
      name: NAME,
      password: PASSWORD,
      autoLockMinutes: 15
    })
    expect(created.payload.categories).toHaveLength(7)

    const saved = await first.save(renamePayload(created.payload, RENAMED, 2))
    expect(saved.revision).toBe(2)
    await first.close()
    expect(first.getSession().status).toBe('welcome')

    const second = await createSession()
    second.bootstrap()
    const opened = await second.open(vaultPath)
    expect(opened.filePath).toBe(vaultPath)
    expect(second.getSession().status).toBe('locked')

    const unlocked = await second.unlock(PASSWORD)
    expect(unlocked.payload.vault.name).toBe(RENAMED)
    expect(unlocked.payload.vault.revision).toBe(2)

    await second.lock('manual')
    await expect(
      second.save(renamePayload(unlocked.payload, '锁定后不可保存', 3))
    ).rejects.toMatchObject({ code: 'E_LOCKED' })
  })

  it('错误密码与非法保存不会改变原文件', async () => {
    const first = await createSession()
    first.bootstrap()
    const created = await first.create({
      path: vaultPath,
      name: NAME,
      password: PASSWORD,
      autoLockMinutes: 15
    })
    await first.close()

    const second = await createSession()
    second.bootstrap()
    await second.open(vaultPath)

    const before = await fs.readFile(vaultPath)
    await expect(second.unlock('wrong password')).rejects.toMatchObject({
      code: 'E_BAD_PASSWORD_OR_CORRUPT'
    })
    expect((await fs.readFile(vaultPath)).equals(before)).toBe(true)

    await second.unlock(PASSWORD)
    const invalid = {
      ...created.payload,
      vault: { ...created.payload.vault, name: '', revision: 2 }
    } as VaultPayload
    await expect(second.save(invalid)).rejects.toMatchObject({
      code: 'E_INVALID_PAYLOAD'
    })
    expect((await fs.readFile(vaultPath)).equals(before)).toBe(true)
  })

  it('磁盘文件、临时文件与日志中不含业务明文', async () => {
    const session = await createSession()
    session.bootstrap()
    const created = await session.create({
      path: vaultPath,
      name: NAME,
      password: PASSWORD,
      autoLockMinutes: 15
    })
    await session.save(renamePayload(created.payload, RENAMED, 2))

    const header = await openVaultHeader(vaultPath)
    expect(header.header).not.toHaveProperty('name')

    const bytes = await fs.readFile(vaultPath)
    const forbidden = [PASSWORD, NAME, RENAMED, '办公', '财务', '客服', '运营', '开发', '邮箱']
    for (const value of forbidden) {
      expect(bytes.includes(Buffer.from(value, 'utf8'))).toBe(false)
    }

    const entries = await fs.readdir(directory)
    expect(entries.filter((entry) => entry.includes('.tmp-'))).toEqual([])
    expect(entries.filter((entry) => entry.endsWith('.log'))).toEqual([])
  })
})
