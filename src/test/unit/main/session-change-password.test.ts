import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { VaultPayload } from '@shared/types/vault'
import type { VaultHeader } from '../../../main/services/crypto'
import { SessionService } from '../../../main/services/session'
import { rekeyVaultFile, type VaultFileSnapshot } from '../../../main/services/vault-file'

const FAST_KDF = { n: 16384, r: 8, p: 1 }
const OLD_PASSWORD = 'old-password-123'
const NEW_PASSWORD = 'new-password-456'
const NAME = '改密测试库'

let directory: string
let vaultPath: string
let session: SessionService

async function openAndUnlock(password: string): Promise<SessionService> {
  const next = new SessionService({ appVersion: '0.1.0-test', kdf: FAST_KDF })
  next.bootstrap()
  await next.open(vaultPath)
  await next.unlock(password)
  return next
}

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'password-workbench-rekey-'))
  vaultPath = join(directory, 'test.vault')
  session = new SessionService({ appVersion: '0.1.0-test', kdf: FAST_KDF })
  session.bootstrap()
  await session.create({
    path: vaultPath,
    name: NAME,
    password: OLD_PASSWORD,
    autoLockMinutes: 15
  })
})

afterEach(async () => {
  session.dispose()
  await fs.rm(directory, { recursive: true, force: true })
})

describe('修改主密码', () => {
  it('改密后旧密码失效、新密码可解锁', async () => {
    await session.changePassword(OLD_PASSWORD, NEW_PASSWORD)
    expect(session.getSession().status).toBe('unlocked')
    session.dispose()

    await expect(openAndUnlock(OLD_PASSWORD)).rejects.toMatchObject({
      code: 'E_BAD_PASSWORD_OR_CORRUPT'
    })

    const next = await openAndUnlock(NEW_PASSWORD)
    expect(next.getSession()).toMatchObject({ status: 'unlocked', vaultName: NAME })
    next.dispose()
  })

  it('成功后延迟锁定并记录改密原因，重新解锁时清除', async () => {
    const fast = new SessionService({
      appVersion: '0.1.0-test',
      kdf: FAST_KDF,
      passwordChangeLockDelayMs: 10
    })
    fast.bootstrap()
    await fast.open(vaultPath)
    await fast.unlock(OLD_PASSWORD)
    await fast.changePassword(OLD_PASSWORD, NEW_PASSWORD)

    expect(fast.getSession()).toMatchObject({ status: 'unlocked', lockReason: null })

    await new Promise((resolve) => setTimeout(resolve, 40))
    expect(fast.getSession()).toMatchObject({ status: 'locked', lockReason: 'password-changed' })

    await fast.unlock(NEW_PASSWORD)
    expect(fast.getSession()).toMatchObject({ status: 'unlocked', lockReason: null })
    fast.dispose()
  })

  it('创建 pre-rekey 备份', async () => {
    await session.changePassword(OLD_PASSWORD, NEW_PASSWORD)
    const entries = await fs.readdir(directory)
    expect(entries.some((entry) => entry.includes('.pre-rekey-'))).toBe(true)
  })

  it('旧密码错误时不改文件', async () => {
    const before = await fs.readFile(vaultPath)
    await expect(session.changePassword('wrong-password', NEW_PASSWORD)).rejects.toMatchObject({
      code: 'E_BAD_PASSWORD_OR_CORRUPT'
    })
    expect((await fs.readFile(vaultPath)).equals(before)).toBe(true)

    const next = await openAndUnlock(OLD_PASSWORD)
    next.dispose()
  })

  it('新密码过短时拒绝且不写备份', async () => {
    const before = await fs.readdir(directory)
    await expect(session.changePassword(OLD_PASSWORD, 'short')).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
    const after = await fs.readdir(directory)
    expect(after.filter((entry) => entry.includes('.pre-rekey-'))).toEqual([])
    expect(after).toHaveLength(before.length)
  })

  it('锁定状态拒绝改密', async () => {
    await session.lock('manual')
    await expect(session.changePassword(OLD_PASSWORD, NEW_PASSWORD)).rejects.toMatchObject({
      code: 'E_LOCKED'
    })
  })
})

describe('rekeyVaultFile 失败保留原文件', () => {
  it('快照不匹配时返回 E_FILE_MODIFIED 且文件不变', async () => {
    const internals = session as unknown as {
      header: VaultHeader
      snapshot: VaultFileSnapshot
      payload: VaultPayload
      dek: Buffer
    }
    const before = await fs.readFile(vaultPath)

    await expect(
      rekeyVaultFile({
        path: vaultPath,
        payload: internals.payload,
        dek: internals.dek,
        header: internals.header,
        snapshot: { ...internals.snapshot, mtimeMs: 0, size: 0 },
        newPassword: NEW_PASSWORD,
        appVersion: '0.1.0-test',
        kdf: FAST_KDF
      })
    ).rejects.toMatchObject({ code: 'E_FILE_MODIFIED' })
    expect((await fs.readFile(vaultPath)).equals(before)).toBe(true)
  })
})
