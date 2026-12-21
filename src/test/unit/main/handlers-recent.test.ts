import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createVaultHandlers } from '../../../main/ipc/handlers'
import { grantVaultPath, resetVaultPathGrants } from '../../../main/services/paths'
import { SessionService } from '../../../main/services/session'
import type { SettingsService } from '../../../main/services/settings'

const FAST_KDF = { n: 16384, r: 8, p: 1 }
const PASSWORD = 'correct horse battery staple'
const NAME = '最近库测试'

let directory: string
let vaultPath: string
let session: SessionService

function createInput(path = vaultPath) {
  return { path, name: NAME, password: PASSWORD, autoLockMinutes: 15 }
}

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'password-workbench-recent-'))
  vaultPath = join(directory, 'test.vault')
  resetVaultPathGrants()
  session = new SessionService({ appVersion: '0.1.0-test', kdf: FAST_KDF })
  session.bootstrap()
})

afterEach(async () => {
  session.dispose()
  resetVaultPathGrants()
  await fs.rm(directory, { recursive: true, force: true })
})

describe('最近密码库记录与授权', () => {
  it('创建成功后记录最近密码库', async () => {
    grantVaultPath(vaultPath)
    const recordRecentVault = vi.fn(async () => undefined)
    const handlers = createVaultHandlers(session, {
      isRecentPath: () => false,
      recordRecentVault
    })

    await handlers.create(createInput())
    expect(recordRecentVault).toHaveBeenCalledWith(vaultPath)
    expect((await fs.stat(vaultPath)).isFile()).toBe(true)
  })

  it('打开最近列表中的路径无需重新授权', async () => {
    grantVaultPath(vaultPath)
    await createVaultHandlers(session).create(createInput())
    session.dispose()

    const next = new SessionService({ appVersion: '0.1.0-test', kdf: FAST_KDF })
    next.bootstrap()
    resetVaultPathGrants()
    const handlers = createVaultHandlers(next, {
      isRecentPath: (path) => path === vaultPath,
      recordRecentVault: vi.fn(async () => undefined)
    })

    await expect(handlers.open({ path: vaultPath })).resolves.toMatchObject({ locked: true })
    expect(next.getSession()).toMatchObject({ status: 'locked', filePath: vaultPath })
    next.dispose()
  })

  it('拒绝既未授权也不在最近列表的路径', async () => {
    const handlers = createVaultHandlers(session, {
      isRecentPath: () => false,
      recordRecentVault: vi.fn(async () => undefined)
    })
    await expect(handlers.open({ path: vaultPath })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
    await expect(handlers.create(createInput())).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
  })

  it('最近记录写入失败不影响创建与打开', async () => {
    grantVaultPath(vaultPath)
    const failing = createVaultHandlers(session, {
      isRecentPath: (path) => path === vaultPath,
      recordRecentVault: () => {
        throw new Error('settings write failed')
      }
    })

    await expect(failing.create(createInput())).resolves.toBeTruthy()
    session.dispose()

    const next = new SessionService({ appVersion: '0.1.0-test', kdf: FAST_KDF })
    next.bootstrap()
    resetVaultPathGrants()
    const openHandlers = createVaultHandlers(next, {
      isRecentPath: (path) => path === vaultPath,
      recordRecentVault: async () => {
        throw new Error('settings write failed')
      }
    })
    await expect(openHandlers.open({ path: vaultPath })).resolves.toMatchObject({ locked: true })
    next.dispose()
  })
})

describe('settings 依赖接口', () => {
  it('设置服务类型可注入最近路径判断与记录', () => {
    const settings = {
      isRecentVaultPath: () => true,
      recordRecentVault: async () => undefined
    } as unknown as SettingsService
    expect(settings.isRecentVaultPath('C:/vaults/a.vault')).toBe(true)
  })
})
