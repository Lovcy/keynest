import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SessionService } from '../../../main/services/session'

const FAST_KDF = { n: 16384, r: 8, p: 1 }
const PASSWORD = 'master-password-123'

let directory: string
let vaultPath: string

function createSession(): SessionService {
  const session = new SessionService({ appVersion: '0.1.0-test', kdf: FAST_KDF })
  session.bootstrap()
  return session
}

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'password-workbench-fallback-backup-'))
  vaultPath = join(directory, 'test.vault')
})

afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true })
})

describe('解锁时的 .bak 兜底备份', () => {
  it('创建密码库后生成 .bak', async () => {
    const session = createSession()
    await session.create({
      path: vaultPath,
      name: '兜底备份测试库',
      password: PASSWORD,
      autoLockMinutes: 15
    })
    session.dispose()

    expect((await fs.stat(`${vaultPath}.bak`)).size).toBeGreaterThan(0)
  })

  it('解锁缺失的 .bak 时补建，本会话内不重复刷新', async () => {
    const creator = createSession()
    await creator.create({
      path: vaultPath,
      name: '兜底备份测试库',
      password: PASSWORD,
      autoLockMinutes: 0
    })
    creator.dispose()
    await fs.rm(`${vaultPath}.bak`)

    const session = createSession()
    await session.open(vaultPath)
    await session.unlock(PASSWORD)
    await expect(fs.stat(`${vaultPath}.bak`)).resolves.toBeTruthy()

    const old = new Date(Date.now() - 48 * 60 * 60 * 1000)
    await fs.utimes(`${vaultPath}.bak`, old, old)
    await session.lock()
    await session.unlock(PASSWORD)

    const mtime = (await fs.stat(`${vaultPath}.bak`)).mtimeMs
    expect(Math.abs(mtime - old.getTime())).toBeLessThan(2_000)
    session.dispose()
  })

  it('新建会话重新解锁时会刷新过期 .bak', async () => {
    const creator = createSession()
    await creator.create({
      path: vaultPath,
      name: '兜底备份测试库',
      password: PASSWORD,
      autoLockMinutes: 0
    })
    creator.dispose()

    const old = new Date(Date.now() - 48 * 60 * 60 * 1000)
    await fs.utimes(`${vaultPath}.bak`, old, old)

    const session = createSession()
    await session.open(vaultPath)
    await session.unlock(PASSWORD)

    const mtime = (await fs.stat(`${vaultPath}.bak`)).mtimeMs
    expect(Math.abs(mtime - Date.now())).toBeLessThan(5_000)
    session.dispose()
  })
})
