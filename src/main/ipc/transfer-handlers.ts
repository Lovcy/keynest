import {
  changePasswordInputSchema,
  decryptImportInputSchema,
  exportVaultInputSchema,
  parseExternalImportInputSchema
} from '@shared/schemas/transfer'
import type {
  ChangePasswordResult,
  DecryptImportResult,
  ExportVaultResult,
  ExternalImportResult,
  ImportTemplateExportResult,
  SafetyBackupResult
} from '@shared/types/ipc'
import { createSafetyBackup } from '../services/backups'
import { VaultError } from '../services/errors'
import type { SessionService } from '../services/session'
import {
  decryptImportFile,
  exportImportTemplateFile,
  exportVaultFile,
  parseExternalImportFile
} from '../services/transfer'
import { parseInput } from './handlers'

export interface TransferHandlerDeps {
  session: SessionService
  appVersion: string
  /** 判断路径是否命中已知密码库，用于阻止导出覆盖其他库。 */
  isKnownVaultPath?: (path: string) => boolean
  /** 打开系统保存对话框选择模板导出位置；取消时返回 `null`。 */
  pickImportTemplatePath?: () => Promise<string | null>
}

export interface TransferHandlers {
  exportVault(input: unknown): Promise<ExportVaultResult>
  decryptImport(input: unknown): Promise<DecryptImportResult>
  parseExternalImport(input: unknown): Promise<ExternalImportResult>
  exportImportTemplate(): Promise<ImportTemplateExportResult>
  createSafetyBackup(): Promise<SafetyBackupResult>
  changePassword(input: unknown): Promise<ChangePasswordResult>
}

export function createTransferHandlers(deps: TransferHandlerDeps): TransferHandlers {
  return {
    async exportVault(input) {
      const parsed = parseInput(exportVaultInputSchema, input)
      return exportVaultFile({
        session: deps.session,
        payload: parsed.payload,
        targetPath: parsed.targetPath,
        exportPassword: parsed.exportPassword,
        passwordMode: parsed.passwordMode,
        appVersion: deps.appVersion,
        isKnownVaultPath: deps.isKnownVaultPath
      })
    },

    async decryptImport(input) {
      const parsed = parseInput(decryptImportInputSchema, input)
      return decryptImportFile({
        session: deps.session,
        path: parsed.path,
        password: parsed.password
      })
    },

    async parseExternalImport(input) {
      const parsed = parseInput(parseExternalImportInputSchema, input)
      return parseExternalImportFile({
        session: deps.session,
        path: parsed.path,
        source: parsed.source
      })
    },

    async exportImportTemplate() {
      if (deps.session.getSession().status !== 'unlocked') {
        throw new VaultError('E_LOCKED')
      }
      if (!deps.pickImportTemplatePath) throw new VaultError('E_DIALOG_CANCELLED')
      const targetPath = await deps.pickImportTemplatePath()
      if (!targetPath) return { path: null }
      return exportImportTemplateFile({ targetPath })
    },

    async createSafetyBackup() {
      if (deps.session.getSession().status !== 'unlocked') {
        throw new VaultError('E_LOCKED')
      }
      const filePath = deps.session.getSession().filePath
      if (!filePath) throw new VaultError('E_LOCKED')
      const path = await createSafetyBackup(filePath, 'pre-import')
      return { path }
    },

    async changePassword(input) {
      const parsed = parseInput(changePasswordInputSchema, input)
      await deps.session.changePassword(parsed.oldPassword, parsed.newPassword)
      return { savedAt: new Date().toISOString() }
    }
  }
}
