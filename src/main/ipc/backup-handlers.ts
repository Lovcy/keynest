import { backupPathInputSchema } from '@shared/schemas/backup'
import type {
  AutoBackupStatus,
  BackupInfo,
  BackupListResult,
  BackupPathInput,
  BackupRestoreResult,
  BackupVerifyResult
} from '@shared/types/backup'
import { AUTO_BACKUP_DELAY_MS, type AutoBackupScheduler } from '../services/auto-backup'
import { createBackup, listBackups, restoreBackup, verifyBackup } from '../services/backups'
import { VaultError } from '../services/errors'
import type { SessionService } from '../services/session'
import type { SettingsService } from '../services/settings'
import { parseInput } from './handlers'

export interface BackupHandlerDeps {
  session: SessionService
  /** 自动备份调度器；未注入时视为没有排队中的备份。 */
  autoBackup?: Pick<AutoBackupScheduler, 'delayMs' | 'getSchedule'>
  /** 应用设置；用于判断已排队的备份在触发时是否仍会生成。 */
  settings?: Pick<SettingsService, 'get'>
}

export interface BackupHandlers {
  list(): Promise<BackupListResult>
  create(): Promise<BackupInfo>
  verify(input: unknown): Promise<BackupVerifyResult>
  restore(input: unknown): Promise<BackupRestoreResult>
}

/**
 * 备份中心 IPC：备份路径一律由主进程按当前会话密码库二次校验，
 * 渲染进程只能传入主进程列出的备份路径。
 */
export function createBackupHandlers(deps: BackupHandlerDeps): BackupHandlers {
  const requireVaultPath = (): string => {
    const filePath = deps.session.getSession().filePath
    if (!filePath) throw new VaultError('E_LOCKED')
    return filePath
  }

  const parsePathInput = (input: unknown): BackupPathInput =>
    parseInput(backupPathInputSchema, input)

  /**
   * 自动备份状态：只有在「开关开启 + 会话解锁 + 密码库路径未变」时
   * 才给出下次备份时间——这三条与定时器触发时的判断一致。
   */
  const resolveAutoBackupStatus = (): AutoBackupStatus => {
    const delayMs = deps.autoBackup?.delayMs ?? AUTO_BACKUP_DELAY_MS
    const schedule = deps.autoBackup?.getSchedule()
    const snapshot = deps.session.getSession()
    const enabled = deps.settings?.get().autoBackupEnabled ?? true

    if (
      !schedule ||
      !enabled ||
      snapshot.status !== 'unlocked' ||
      snapshot.filePath !== schedule.vaultPath
    ) {
      return { delayMs, nextRunAt: null }
    }
    return { delayMs, nextRunAt: new Date(schedule.fireAt).toISOString() }
  }

  return {
    async list() {
      // 锁定态没有当前密码库，返回空列表而不是报错。
      const snapshot = deps.session.getSession()
      const autoBackup = resolveAutoBackupStatus()
      if (snapshot.status !== 'unlocked' || !snapshot.filePath) {
        return { backups: [], autoBackup }
      }
      return { backups: await listBackups(snapshot.filePath), autoBackup }
    },

    async create() {
      const filePath = requireVaultPath()
      return createBackup(filePath)
    },

    async verify(input) {
      const parsed = parsePathInput(input)
      return verifyBackup({
        vaultPath: requireVaultPath(),
        backupPath: parsed.path,
        password: parsed.password
      })
    },

    async restore(input) {
      const parsed = parsePathInput(input)
      return restoreBackup({
        session: deps.session,
        vaultPath: requireVaultPath(),
        backupPath: parsed.path,
        password: parsed.password
      })
    }
  }
}
