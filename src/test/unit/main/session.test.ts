import { createHash, randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bytesToBase64 } from '@shared/images'
import type { VaultPayload } from '@shared/types/vault'
import { SESSION_EVENTS, SessionService } from '../../../main/services/session'
import { registerPowerLock } from '../../../main/services/power-monitor'
import { lockPathFor } from '../../../main/services/file-lock'

const FAST_KDF = { n: 16384, r: 8, p: 1 }
const PASSWORD = 'correct horse battery staple'
const NAME = '测试密码库'

let directory: string
let vaultPath: string
let session: SessionService

function createSession(overrides: Partial<ConstructorParameters<typeof SessionService>[0]> = {}) {
  return new SessionService({
    appVersion: '0.1.0-test',
    kdf: FAST_KDF,
    autoLockCheckIntervalMs: 1_000,
    lockWaitMs: 50,
    ...overrides
  })
}

async function createVault(service: SessionService, autoLockMinutes: 0 | 5 | 15 | 30 = 15) {
  service.bootstrap()
  return service.create({
    path: vaultPath,
    name: NAME,
    password: PASSWORD,
    autoLockMinutes
  })
}

function renamePayload(payload: VaultPayload, name: string, revision: number): VaultPayload {
  return {
    ...payload,
    vault: { ...payload.vault, name, revision, updatedAt: new Date().toISOString() }
  }
}

function settingsPayload(
  payload: VaultPayload,
  settings: Partial<VaultPayload['vault']['settings']>,
  revision: number
): VaultPayload {
  return {
    ...payload,
    vault: {
      ...payload.vault,
      revision,
      updatedAt: new Date().toISOString(),
      settings: { ...payload.vault.settings, ...settings }
    }
  }
}

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'keynest-session-'))
  vaultPath = join(directory, 'test.vault')
  session = createSession()
})

afterEach(async () => {
  session.dispose()
  vi.useRealTimers()
  await fs.rm(directory, { recursive: true, force: true })
})

describe('会话生命周期', () => {
  it('创建后进入解锁态并可锁定、重新解锁与关闭', async () => {
    session.bootstrap()
    expect(session.getSession().status).toBe('welcome')

    const created = await createVault(session)
    expect(session.getSession()).toMatchObject({ status: 'unlocked', vaultName: NAME })
    expect(created.payload.vault.id).toBe(created.meta.id)
    await expect(fs.stat(vaultPath)).resolves.toBeTruthy()

    await session.lock('manual')
    expect(session.getSession().status).toBe('locked')

    await expect(session.save(renamePayload(created.payload, '不应保存', 2))).rejects.toMatchObject(
      { code: 'E_LOCKED' }
    )

    await expect(session.unlock('wrong password')).rejects.toMatchObject({
      code: 'E_BAD_PASSWORD_OR_CORRUPT'
    })
    expect(session.getSession().status).toBe('locked')

    const unlocked = await session.unlock(PASSWORD)
    expect(unlocked.payload.vault.name).toBe(NAME)
    expect(session.getSession().status).toBe('unlocked')

    await session.close()
    expect(session.getSession()).toMatchObject({
      status: 'welcome',
      filePath: null,
      vaultName: null
    })
  })

  it('解锁返回迁移元数据（当前版本不迁移）', async () => {
    await createVault(session)
    await session.lock('manual')

    const unlocked = await session.unlock(PASSWORD)
    expect(unlocked.migration).toEqual({
      performed: false,
      fromVersion: 5,
      toVersion: 5
    })
  })

  it('打开已有密码库先进入锁定态，再解锁', async () => {
    const created = await createVault(session)

    const second = createSession()
    try {
      second.bootstrap()
      const opened = await second.open(vaultPath)
      expect(opened).toEqual({ locked: true, filePath: vaultPath })
      expect(second.getSession().status).toBe('locked')

      const unlocked = await second.unlock(PASSWORD)
      expect(unlocked.payload.vault.id).toBe(created.payload.vault.id)
      expect(second.getSession().vaultName).toBe(NAME)
    } finally {
      second.dispose()
    }
  })

  it('解锁态下不能重复创建或打开', async () => {
    await createVault(session)
    await expect(
      session.create({
        path: join(directory, 'other.vault'),
        name: '另一个库',
        password: PASSWORD,
        autoLockMinutes: 15
      })
    ).rejects.toMatchObject({ code: 'E_INVALID_INPUT' })
    await expect(session.open(vaultPath)).rejects.toMatchObject({ code: 'E_INVALID_INPUT' })
  })

  it('保存成功后会话 vaultName 同步为新名称，过期保存不更新', async () => {
    const created = await createVault(session)
    expect(session.getSession().vaultName).toBe(NAME)

    await session.save(renamePayload(created.payload, '工作密码库', 2))
    expect(session.getSession().vaultName).toBe('工作密码库')

    await session.save(renamePayload(created.payload, '过期的旧名称', 1))
    expect(session.getSession().vaultName).toBe('工作密码库')

    await session.lock('manual')
    const unlocked = await session.unlock(PASSWORD)
    expect(session.getSession().vaultName).toBe('工作密码库')
    expect(unlocked.payload.vault.name).toBe('工作密码库')
  })

  it('保存失败保持原名称', async () => {
    const created = await createVault(session)
    await fs.appendFile(vaultPath, Buffer.from([0]))

    await expect(session.save(renamePayload(created.payload, '不应生效', 2))).rejects.toMatchObject(
      { code: 'E_FILE_MODIFIED' }
    )
    expect(session.getSession().vaultName).toBe(NAME)
  })

  it('保存递增数据并忽略旧 revision', async () => {
    const created = await createVault(session)

    const first = renamePayload(created.payload, '第一次改名', 2)
    const saved = await session.save(first)
    expect(saved.revision).toBe(2)

    const stale = renamePayload(created.payload, '过期的旧数据', 1)
    const ignored = await session.save(stale)
    expect(ignored.revision).toBe(2)

    await session.lock('manual')
    const unlocked = await session.unlock(PASSWORD)
    expect(unlocked.payload.vault.name).toBe('第一次改名')
  })
})

describe('保存完整性', () => {
  it('非法 payload 触发 save-error 且不推进上次成功 revision', async () => {
    const created = await createVault(session)
    const saveError = vi.fn()
    session.events.on(SESSION_EVENTS.saveError, saveError)

    const invalid: VaultPayload = {
      ...created.payload,
      vault: {
        ...created.payload.vault,
        name: '非法保存',
        revision: 2,
        updatedAt: new Date().toISOString()
      },
      credentials: [
        {
          id: randomUUID(),
          name: '悬空引用',
          type: 'website',
          url: '',
          typeFields: {},
          imageId: null,
          tagIds: [randomUUID()],
          notes: '',
          favorite: false,
          pinned: false,
          items: [],
          createdAt: '2026-12-17T00:00:00.000Z',
          updatedAt: '2026-12-17T00:00:00.000Z',
          lastUsedAt: null
        }
      ]
    }

    await expect(session.save(invalid)).rejects.toMatchObject({ code: 'E_INVALID_PAYLOAD' })
    expect(saveError).toHaveBeenCalledWith({ code: 'E_INVALID_PAYLOAD' })

    const valid = renamePayload(created.payload, '合法保存', 2)
    await expect(session.save(valid)).resolves.toMatchObject({ revision: 2 })

    await session.lock('manual')
    const unlocked = await session.unlock(PASSWORD)
    expect(unlocked.payload.vault.name).toBe('合法保存')
    expect(unlocked.payload.vault.revision).toBe(2)
  })

  it('合法含图片 payload 可保存并在重新解锁后保持一致', async () => {
    const created = await createVault(session)
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])
    const imageId = createHash('sha256').update(pngBytes).digest('hex')
    const now = '2026-12-17T00:00:00.000Z'
    const payload: VaultPayload = {
      ...created.payload,
      vault: {
        ...created.payload.vault,
        revision: 2,
        updatedAt: new Date().toISOString()
      },
      images: {
        [imageId]: {
          id: imageId,
          mime: 'image/png',
          size: pngBytes.byteLength,
          sha256: imageId,
          data: bytesToBase64(pngBytes),
          createdAt: now
        }
      },
      credentials: [
        {
          id: randomUUID(),
          name: '银行卡示例',
          type: 'bank-card',
          url: '',
          typeFields: { bankName: '示例银行', cardNumber: '00001234', holder: '张三' },
          imageId,
          tagIds: [],
          notes: '仅用于测试',
          favorite: true,
          pinned: false,
          items: [
            {
              passwordHistory: [],
              id: randomUUID(),
              name: '主卡',
              username: '',
              password: '001234',
              notes: '',
              isDefault: true,
              createdAt: now,
              updatedAt: now
            }
          ],
          createdAt: now,
          updatedAt: now,
          lastUsedAt: null
        }
      ]
    }

    await expect(session.save(payload)).resolves.toMatchObject({ revision: 2 })
    await session.lock('manual')
    const unlocked = await session.unlock(PASSWORD)
    expect(unlocked.payload.images[imageId]).toMatchObject({ id: imageId, size: 9 })
    expect(unlocked.payload.credentials[0]).toMatchObject({
      name: '银行卡示例',
      type: 'bank-card',
      imageId
    })
    expect(unlocked.payload.credentials[0].items[0].password).toBe('001234')
  })
})

describe('自动锁定', () => {
  it('空闲到期后发送 lock-pending 并强制锁定', async () => {
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval']
    })
    session = createSession()
    await createVault(session, 5)

    const pending = vi.fn()
    const locked = vi.fn()
    session.events.on(SESSION_EVENTS.lockPending, pending)
    session.events.on(SESSION_EVENTS.locked, locked)

    vi.advanceTimersByTime(5 * 60_000)
    expect(pending).toHaveBeenCalledTimes(1)
    expect(session.getSession().status).toBe('unlocked')

    vi.advanceTimersByTime(50)
    expect(locked).toHaveBeenCalledWith({ reason: 'idle-timeout' })
    expect(session.getSession().status).toBe('locked')
  })

  it('用户活动会推迟自动锁定', async () => {
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval']
    })
    session = createSession()
    await createVault(session, 5)

    vi.advanceTimersByTime(4 * 60_000)
    session.touch()
    vi.advanceTimersByTime(4 * 60_000)
    expect(session.getSession().status).toBe('unlocked')

    vi.advanceTimersByTime(1 * 60_000 + 1_000)
    vi.advanceTimersByTime(50)
    expect(session.getSession().status).toBe('locked')
  })

  it('配置为从不自动锁定时不因空闲锁定', async () => {
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval']
    })
    session = createSession()
    await createVault(session, 0)

    vi.advanceTimersByTime(24 * 60 * 60_000)
    expect(session.getSession().status).toBe('unlocked')
  })

  it('锁定握手期间手动锁定立即生效且只通知一次', async () => {
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval']
    })
    session = createSession()
    await createVault(session, 5)

    const locked = vi.fn()
    session.events.on(SESSION_EVENTS.locked, locked)
    vi.advanceTimersByTime(5 * 60_000)

    await session.lock('manual')
    expect(locked).toHaveBeenCalledTimes(1)
    expect(locked).toHaveBeenCalledWith({ reason: 'manual' })

    vi.advanceTimersByTime(50)
    expect(locked).toHaveBeenCalledTimes(1)
  })

  it('保存新的自动锁定时间后立即按新值计时', async () => {
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval']
    })
    session = createSession()
    const created = await createVault(session, 15)
    const pending = vi.fn()
    session.events.on(SESSION_EVENTS.lockPending, pending)

    await session.save(settingsPayload(created.payload, { autoLockMinutes: 5 }, 2))
    vi.advanceTimersByTime(5 * 60_000)

    expect(pending).toHaveBeenCalledTimes(1)
  })

  it('保存改为从前后不再因空闲自动锁定', async () => {
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval']
    })
    session = createSession()
    const created = await createVault(session, 5)

    vi.advanceTimersByTime(60_000)
    await session.save(settingsPayload(created.payload, { autoLockMinutes: 0 }, 2))
    vi.advanceTimersByTime(24 * 60 * 60_000)

    expect(session.getSession().status).toBe('unlocked')
  })

  it('保存后剪贴板清除时长立即读取新值', async () => {
    const created = await createVault(session, 15)
    expect(session.getClipboardClearSeconds()).toBe(30)

    await session.save(settingsPayload(created.payload, { clipboardClearSeconds: 60 }, 2))
    expect(session.getClipboardClearSeconds()).toBe(60)

    const second = settingsPayload(created.payload, { clipboardClearSeconds: 0 }, 3)
    await session.save(second)
    expect(session.getClipboardClearSeconds()).toBe(0)
  })
})

describe('跨进程写入锁', () => {
  async function lockFileExists(): Promise<boolean> {
    try {
      await fs.stat(lockPathFor(vaultPath))
      return true
    } catch {
      return false
    }
  }

  it('解锁后持有锁文件，锁定与关闭后释放', async () => {
    await createVault(session)
    expect(await lockFileExists()).toBe(true)

    await session.lock('manual')
    expect(await lockFileExists()).toBe(false)

    await session.unlock(PASSWORD)
    expect(await lockFileExists()).toBe(true)

    await session.close()
    expect(await lockFileExists()).toBe(false)
  })

  it('dispose 释放锁文件', async () => {
    await createVault(session)
    expect(await lockFileExists()).toBe(true)

    await session.dispose()
    expect(await lockFileExists()).toBe(false)
  })

  it('解锁失败时释放锁文件并保持锁定态', async () => {
    await createVault(session)
    await session.lock('manual')

    await expect(session.unlock('wrong password')).rejects.toMatchObject({
      code: 'E_BAD_PASSWORD_OR_CORRUPT'
    })
    expect(session.getSession().status).toBe('locked')
    expect(await lockFileExists()).toBe(false)
  })
})

describe('系统电源事件', () => {
  it('休眠与锁屏触发立即锁定', async () => {
    const listeners = new Map<string, () => void>()
    registerPowerLock(
      {
        on(event, listener) {
          listeners.set(event, listener)
          return this
        }
      },
      session
    )

    await createVault(session)
    listeners.get('suspend')?.()
    expect(session.getSession().status).toBe('locked')

    await session.unlock(PASSWORD)
    listeners.get('lock-screen')?.()
    expect(session.getSession().status).toBe('locked')
  })
})
