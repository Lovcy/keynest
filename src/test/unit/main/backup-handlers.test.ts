import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createBackup: vi.fn(),
  listBackups: vi.fn(),
  restoreBackup: vi.fn(),
  verifyBackup: vi.fn()
}))

vi.mock('../../../main/services/backups', () => ({
  createBackup: mocks.createBackup,
  listBackups: mocks.listBackups,
  restoreBackup: mocks.restoreBackup,
  verifyBackup: mocks.verifyBackup
}))

import { createBackupHandlers } from '../../../main/ipc/backup-handlers'
import type { AutoBackupSchedule, AutoBackupScheduler } from '../../../main/services/auto-backup'
import type { SessionService } from '../../../main/services/session'
import type { SettingsService } from '../../../main/services/settings'

const VAULT_PATH = 'C:/vaults/mine.vault'
const BACKUP_PATH = 'C:/vaults/.backup-20261224100000000.vault'
const DELAY_MS = 300_000
const FIRE_AT = '2026-12-24T02:05:00.000Z'

function createSession(options: { status?: 'unlocked' | 'locked'; filePath?: string | null } = {}) {
  return {
    getSession: () => ({
      status: options.status ?? 'unlocked',
      filePath: options.filePath === undefined ? VAULT_PATH : options.filePath,
      vaultName: 'mine'
    })
  } as unknown as SessionService
}

function createSettings(autoBackupEnabled = true): SettingsService {
  return { get: () => ({ autoBackupEnabled }) } as unknown as SettingsService
}

function createAutoBackup(schedule: AutoBackupSchedule | null = null): AutoBackupScheduler {
  return {
    delayMs: DELAY_MS,
    getSchedule: () => schedule
  } as unknown as AutoBackupScheduler
}

function createHandlers(
  options: {
    status?: 'unlocked' | 'locked'
    filePath?: string | null
    autoBackupEnabled?: boolean
    schedule?: AutoBackupSchedule | null
  } = {}
) {
  return createBackupHandlers({
    session: createSession(options),
    settings: createSettings(options.autoBackupEnabled ?? true),
    autoBackup: createAutoBackup(options.schedule ?? null)
  })
}

describe('备份中心 IPC', () => {
  it('锁定态列出空备份列表且不读目录', async () => {
    mocks.listBackups.mockClear()
    const handlers = createHandlers({ status: 'locked' })

    await expect(handlers.list()).resolves.toEqual({
      backups: [],
      autoBackup: { delayMs: DELAY_MS, nextRunAt: null }
    })
    expect(mocks.listBackups).not.toHaveBeenCalled()
  })

  it('解锁态列出当前密码库的备份', async () => {
    const backups = [
      { path: BACKUP_PATH, createdAt: '2026-12-24T02:00:00.000Z', size: 1024, relation: 'changed' }
    ]
    mocks.listBackups.mockResolvedValueOnce(backups)
    const handlers = createHandlers()

    await expect(handlers.list()).resolves.toEqual({
      backups,
      autoBackup: { delayMs: DELAY_MS, nextRunAt: null }
    })
    expect(mocks.listBackups).toHaveBeenCalledWith(VAULT_PATH)
  })

  it('已排队且开关开启时给出下次备份时间', async () => {
    mocks.listBackups.mockResolvedValueOnce([])
    const handlers = createHandlers({
      schedule: { vaultPath: VAULT_PATH, fireAt: Date.parse(FIRE_AT) }
    })

    await expect(handlers.list()).resolves.toEqual({
      backups: [],
      autoBackup: { delayMs: DELAY_MS, nextRunAt: FIRE_AT }
    })
  })

  it('自动备份关闭时不给出下次备份时间', async () => {
    mocks.listBackups.mockResolvedValueOnce([])
    const handlers = createHandlers({
      autoBackupEnabled: false,
      schedule: { vaultPath: VAULT_PATH, fireAt: Date.parse(FIRE_AT) }
    })

    const result = await handlers.list()
    expect(result.autoBackup).toEqual({ delayMs: DELAY_MS, nextRunAt: null })
  })

  it('排队针对其他密码库时不给出下次备份时间', async () => {
    mocks.listBackups.mockResolvedValueOnce([])
    const handlers = createHandlers({
      schedule: { vaultPath: 'C:/vaults/other.vault', fireAt: Date.parse(FIRE_AT) }
    })

    const result = await handlers.list()
    expect(result.autoBackup).toEqual({ delayMs: DELAY_MS, nextRunAt: null })
  })

  it('未注入调度器时延迟为默认 5 分钟且没有下次备份', async () => {
    mocks.listBackups.mockResolvedValueOnce([])
    const handlers = createBackupHandlers({ session: createSession() })

    await expect(handlers.list()).resolves.toEqual({
      backups: [],
      autoBackup: { delayMs: 5 * 60 * 1000, nextRunAt: null }
    })
  })

  it('未解锁时创建备份返回 E_LOCKED', async () => {
    const handlers = createBackupHandlers({
      session: createSession({ status: 'locked', filePath: null })
    })
    await expect(handlers.create()).rejects.toMatchObject({ code: 'E_LOCKED' })
    expect(mocks.createBackup).not.toHaveBeenCalled()
  })

  it('创建备份使用当前会话密码库路径', async () => {
    mocks.createBackup.mockResolvedValueOnce({
      path: BACKUP_PATH,
      createdAt: '2026-12-24T02:00:00.000Z',
      size: 1024,
      relation: 'identical'
    })
    const handlers = createBackupHandlers({ session: createSession() })

    await expect(handlers.create()).resolves.toMatchObject({ path: BACKUP_PATH })
    expect(mocks.createBackup).toHaveBeenCalledWith(VAULT_PATH)
  })

  it('验证备份透传备份路径与密码', async () => {
    mocks.verifyBackup.mockResolvedValueOnce({
      createdAt: '2026-12-24T02:00:00.000Z',
      stats: { credentials: 3, items: 5, images: 1 }
    })
    const handlers = createBackupHandlers({ session: createSession() })

    await expect(
      handlers.verify({ path: BACKUP_PATH, password: 'master-password' })
    ).resolves.toMatchObject({ stats: { credentials: 3 } })
    expect(mocks.verifyBackup).toHaveBeenCalledWith({
      vaultPath: VAULT_PATH,
      backupPath: BACKUP_PATH,
      password: 'master-password'
    })
  })

  it('拒绝缺少密码或路径的验证入参', async () => {
    const handlers = createBackupHandlers({ session: createSession() })

    await expect(handlers.verify({ path: BACKUP_PATH })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
    await expect(handlers.verify({ password: 'master-password' })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
    expect(mocks.verifyBackup).not.toHaveBeenCalled()
  })

  it('恢复备份透传会话、路径与密码', async () => {
    mocks.restoreBackup.mockResolvedValueOnce({
      createdAt: '2026-12-24T02:00:00.000Z',
      stats: { credentials: 1, items: 1, images: 0 }
    })
    const session = createSession()
    const handlers = createBackupHandlers({ session })

    await expect(
      handlers.restore({ path: BACKUP_PATH, password: 'master-password' })
    ).resolves.toMatchObject({ createdAt: '2026-12-24T02:00:00.000Z' })
    expect(mocks.restoreBackup).toHaveBeenCalledWith({
      session,
      vaultPath: VAULT_PATH,
      backupPath: BACKUP_PATH,
      password: 'master-password'
    })
  })

  it('会话没有密码库路径时恢复返回 E_LOCKED', async () => {
    const handlers = createBackupHandlers({
      session: createSession({ status: 'locked', filePath: null })
    })
    await expect(
      handlers.restore({ path: BACKUP_PATH, password: 'master-password' })
    ).rejects.toMatchObject({ code: 'E_LOCKED' })
    expect(mocks.restoreBackup).not.toHaveBeenCalled()
  })
})
