import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { VaultPayload } from '@shared/types/vault'
import { createVaultHandlers } from '../../../main/ipc/handlers'
import { resetVaultPathGrants, grantVaultPath } from '../../../main/services/paths'
import { SessionService } from '../../../main/services/session'

const FAST_KDF = { n: 16384, r: 8, p: 1 }
const PASSWORD = 'correct horse battery staple'
const NAME = '测试密码库'

let directory: string
let vaultPath: string
let session: SessionService
let handlers: ReturnType<typeof createVaultHandlers>

function createInput(overrides: Record<string, unknown> = {}) {
  return {
    path: vaultPath,
    name: NAME,
    password: PASSWORD,
    autoLockMinutes: 15,
    ...overrides
  }
}

function renamePayload(payload: VaultPayload, name: string, revision: number): VaultPayload {
  return {
    ...payload,
    vault: { ...payload.vault, name, revision, updatedAt: new Date().toISOString() }
  }
}

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'password-workbench-handlers-'))
  vaultPath = join(directory, 'test.vault')
  resetVaultPathGrants()
  session = new SessionService({
    appVersion: '0.1.0-test',
    kdf: FAST_KDF,
    autoLockCheckIntervalMs: 1_000,
    lockWaitMs: 50
  })
  session.bootstrap()
  handlers = createVaultHandlers(session)
})

afterEach(async () => {
  session.dispose()
  resetVaultPathGrants()
  await fs.rm(directory, { recursive: true, force: true })
})

describe('创建与路径授权', () => {
  it('非法字段返回 E_INVALID_INPUT 且不写盘', async () => {
    grantVaultPath(vaultPath)
    await expect(handlers.create(createInput({ name: '   ' }))).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
    await expect(fs.stat(vaultPath)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('未授权路径返回 E_INVALID_INPUT 且不写盘', async () => {
    await expect(handlers.create(createInput())).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
    await expect(fs.stat(vaultPath)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('授权路径可创建密码库', async () => {
    grantVaultPath(vaultPath)
    const result = await handlers.create(createInput())
    expect(result.payload.vault.name).toBe(NAME)
    expect(handlers.getSession()).toMatchObject({ status: 'unlocked', vaultName: NAME })
  })
})

describe('锁定、解锁与保存', () => {
  it('重复锁定返回 E_LOCKED，锁定后保存被拒绝', async () => {
    grantVaultPath(vaultPath)
    const created = await handlers.create(createInput())

    await handlers.lock({ reason: 'manual' })
    expect(handlers.getSession().status).toBe('locked')
    await expect(handlers.lock({ reason: 'manual' })).rejects.toMatchObject({
      code: 'E_LOCKED'
    })
    await expect(
      handlers.save({ payload: renamePayload(created.payload, '不能保存', 2) })
    ).rejects.toMatchObject({ code: 'E_LOCKED' })
  })

  it('错误密码保持锁定，正确密码恢复并允许保存', async () => {
    grantVaultPath(vaultPath)
    const created = await handlers.create(createInput())
    await handlers.lock({ reason: 'manual' })

    await expect(handlers.unlock({ password: 'wrong' })).rejects.toMatchObject({
      code: 'E_BAD_PASSWORD_OR_CORRUPT'
    })
    expect(handlers.getSession().status).toBe('locked')

    const unlocked = await handlers.unlock({ password: PASSWORD })
    expect(unlocked.payload.vault.id).toBe(created.payload.vault.id)

    const saved = await handlers.save({
      payload: renamePayload(created.payload, '保存成功', 2)
    })
    expect(saved.revision).toBe(2)
  })

  it('打开未授权文件被拒绝，授权后进入锁定态', async () => {
    grantVaultPath(vaultPath)
    await handlers.create(createInput())
    await handlers.close()

    resetVaultPathGrants()
    await expect(handlers.open({ path: vaultPath })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })

    grantVaultPath(vaultPath)
    const opened = await handlers.open({ path: vaultPath })
    expect(opened).toEqual({ locked: true, filePath: vaultPath })
    expect(handlers.getSession().status).toBe('locked')
  })

  it('保存非法 payload 返回 E_INVALID_INPUT', async () => {
    grantVaultPath(vaultPath)
    await handlers.create(createInput())
    await expect(
      handlers.save({ payload: { schemaVersion: 2, vault: null } })
    ).rejects.toMatchObject({ code: 'E_INVALID_INPUT' })
  })
})
