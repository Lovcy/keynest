import type { ErrorCode } from '../error-codes'
import type { MigrationMeta } from '../migrations'
import type { PasswordGeneratorOptions } from '../password-generator'
import type { BackupInfo, BackupPathInput, BackupRestoreResult, BackupVerifyResult } from './backup'
import type { BrowserSaveReply, BrowserSaveRequest } from './bridge'
import type { Result } from './common'
import type { AppSettings } from './settings'
import type { AutoLockMinutes, VaultMeta, VaultPayload } from './vault'

export interface AppBootstrap {
  settings: AppSettings
  recentVaults: string[]
  version: string
  platform: string
}

export interface PathSelection {
  path: string
}

export interface CreateVaultInput {
  path: string
  name: string
  password: string
  autoLockMinutes: AutoLockMinutes
}

export interface CreateVaultResult {
  payload: VaultPayload
  meta: VaultMeta
}

export interface OpenVaultInput {
  path: string
}

export interface OpenVaultResult {
  filePath: string
  locked: true
}

export interface UnlockInput {
  password: string
}

export interface UnlockResult {
  payload: VaultPayload
  /** 解锁时是否发生了 payload 迁移（不含任何凭据内容）。 */
  migration?: MigrationMeta
}

export type SessionStatus = 'boot' | 'welcome' | 'locked' | 'unlocked'

export interface SessionSnapshot {
  status: SessionStatus
  filePath: string | null
  vaultName: string | null
  lockReason?: string | null
}

export interface SaveVaultInput {
  payload: VaultPayload
}

export interface SaveVaultResult {
  savedAt: string
  revision: number
}

export interface LockInput {
  reason?: string
}

export interface ChangePasswordInput {
  oldPassword: string
  newPassword: string
}

export interface ChangePasswordResult {
  savedAt: string
}

export interface ExportVaultInput {
  payload: VaultPayload
  targetPath: string
  exportPassword: string
  passwordMode: 'master' | 'custom'
}

export interface ExportVaultResult {
  exportedAt: string
}

export interface DecryptImportInput {
  path: string
  password: string
}

export interface ImportStats {
  credentials: number
  items: number
  images: number
}

export interface DecryptImportResult {
  payload: VaultPayload
  stats: ImportStats
}

export interface ParseExternalImportInput {
  path: string
}

export interface ExternalImportFailureInfo {
  /** 原始文件中的行号，从 1 开始且包含表头行。 */
  line: number
  reason: ErrorCode
}

export interface ExternalImportResult {
  payload: VaultPayload
  stats: ImportStats
  /** 解析失败的行；不含任何字段值，仅本次导入会话使用。 */
  failures: ExternalImportFailureInfo[]
  /** 解析成功但未通过行级校验的行数。 */
  failedRows: number
}

export interface SafetyBackupResult {
  path: string | null
}

export type CopyKind = 'username' | 'password' | 'card-number' | 'pin'

export interface CopyInput {
  value: string
  kind: CopyKind
}

export interface CopyResult {
  clearAt: number | null
}

export interface GeneratePasswordResult {
  value: string
}

export interface SettingsResult {
  settings: AppSettings
}

export interface ForgetRecentVaultInput {
  path: string
}

export interface LockedEvent {
  reason: string
}

export interface LockPendingEvent {
  deadline: number
}

export interface SaveErrorEvent {
  code: ErrorCode
}

export interface ClipboardClearedEvent {
  kind: CopyKind
  cleared: boolean
}

export interface ExtensionHostRegistration {
  chrome: boolean
  edge: boolean
}

/** 随应用分发的扩展信息；不含任何凭据内容。 */
export interface ExtensionInfo {
  extensionDir: string
  available: boolean
  extensionId: string
  /** 扩展 manifest 中的版本；清单缺失或无法解析时为 null。 */
  version: string | null
  hostRegistered: ExtensionHostRegistration
}

/**
 * preload 通过 contextBridge 暴露的唯一 API 面。
 * 渲染进程不得直接访问 ipcRenderer、Node 或文件系统。
 */
export interface WorkbenchApi {
  app: {
    bootstrap(): Promise<Result<AppBootstrap>>
  }
  dialog: {
    pickVault(): Promise<Result<PathSelection | null>>
    pickNewVaultPath(input: { defaultName: string }): Promise<Result<PathSelection | null>>
    pickImportFile(): Promise<Result<PathSelection | null>>
    pickExternalImportFile(): Promise<Result<PathSelection | null>>
    pickExportPath(input: { defaultName: string }): Promise<Result<PathSelection | null>>
  }
  vault: {
    create(input: CreateVaultInput): Promise<Result<CreateVaultResult>>
    open(input: OpenVaultInput): Promise<Result<OpenVaultResult>>
    unlock(input: UnlockInput): Promise<Result<UnlockResult>>
    getSession(): Promise<Result<SessionSnapshot>>
    save(input: SaveVaultInput): Promise<Result<SaveVaultResult>>
    lock(input?: LockInput): Promise<Result<void>>
    changePassword(input: ChangePasswordInput): Promise<Result<ChangePasswordResult>>
    exportVault(input: ExportVaultInput): Promise<Result<ExportVaultResult>>
    decryptImport(input: DecryptImportInput): Promise<Result<DecryptImportResult>>
    parseExternalImport(input: ParseExternalImportInput): Promise<Result<ExternalImportResult>>
    createSafetyBackup(): Promise<Result<SafetyBackupResult>>
    close(): Promise<Result<void>>
  }
  clipboard: {
    copy(input: CopyInput): Promise<Result<CopyResult>>
    clear(): Promise<Result<void>>
  }
  password: {
    generate(options: PasswordGeneratorOptions): Promise<Result<GeneratePasswordResult>>
  }
  backup: {
    list(): Promise<Result<BackupInfo[]>>
    create(): Promise<Result<BackupInfo>>
    verify(input: BackupPathInput): Promise<Result<BackupVerifyResult>>
    restore(input: BackupPathInput): Promise<Result<BackupRestoreResult>>
  }
  shell: {
    openUrl(url: string): Promise<Result<void>>
  }
  settings: {
    get(): Promise<Result<SettingsResult>>
    update(patch: Partial<AppSettings>): Promise<Result<SettingsResult>>
    forgetRecent(input: ForgetRecentVaultInput): Promise<Result<SettingsResult>>
  }
  session: {
    touch(): Promise<Result<void>>
  }
  extension: {
    getInfo(): Promise<Result<ExtensionInfo>>
    reveal(): Promise<Result<void>>
  }
  browser: {
    /** 界面回执一次浏览器保存请求。 */
    saveReply(reply: BrowserSaveReply): Promise<Result<void>>
  }
  events: {
    onLocked(listener: (event: LockedEvent) => void): () => void
    onLockPending(listener: (event: LockPendingEvent) => void): () => void
    onSaveError(listener: (event: SaveErrorEvent) => void): () => void
    onClipboardCleared(listener: (event: ClipboardClearedEvent) => void): () => void
    onBrowserSaveRequest(listener: (request: BrowserSaveRequest) => void): () => void
  }
}
