import { backupPathInputSchema } from '@shared/schemas/backup'
import type {
  BackupInfo,
  BackupPathInput,
  BackupRestoreResult,
  BackupVerifyResult
} from '@shared/types/backup'
import { createBackup, listBackups, restoreBackup, verifyBackup } from '../services/backups'
import { VaultError } from '../services/errors'
import type { SessionService } from '../services/session'
import { parseInput } from './handlers'

export interface BackupHandlerDeps {
  session: SessionService
}

export interface BackupHandlers {
  list(): Promise<BackupInfo[]>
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

  return {
    async list() {
      // 锁定态没有当前密码库，返回空列表而不是报错。
      const filePath = deps.session.getSession().filePath
      if (deps.session.getSession().status !== 'unlocked' || !filePath) return []
      return listBackups(filePath)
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
