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
  SafetyBackupResult
} from '@shared/types/ipc'
import { createSafetyBackup } from '../services/backups'
import { VaultError } from '../services/errors'
import type { SessionService } from '../services/session'
import { decryptImportFile, exportVaultFile, parseExternalImportFile } from '../services/transfer'
import { parseInput } from './handlers'

export interface TransferHandlerDeps {
  session: SessionService
  appVersion: string
}

export interface TransferHandlers {
  exportVault(input: unknown): Promise<ExportVaultResult>
  decryptImport(input: unknown): Promise<DecryptImportResult>
  parseExternalImport(input: unknown): Promise<ExternalImportResult>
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
        appVersion: deps.appVersion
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
      return parseExternalImportFile({ session: deps.session, path: parsed.path })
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
