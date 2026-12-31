import type { ErrorCode } from '../error-codes'
import type { ImportSource } from '../import/source-rules'
import type { MigrationMeta } from '../migrations'
import type { PasswordGeneratorOptions } from '../password-generator'
import type {
  BackupInfo,
  BackupListResult,
  BackupPathInput,
  BackupRestoreResult,
  BackupVerifyResult
} from './backup'
import type { BrowserSaveReply, BrowserSaveRequest } from './bridge'
import type { Result } from './common'
import type { AppSettings, VaultLibraryEntry } from './settings'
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
  /** 用户显式指定的来源；缺省时按表头自动识别。 */
  source?: ImportSource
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
  /** 图标列引用了缺失或不支持的图片而被跳过的行；凭据本身仍会导入。 */
  imageFailures: ExternalImportFailureInfo[]
  /** 实际生效的来源；解析失败时为 `null`。 */
  source: ImportSource | null
  /** 用户显式指定的来源与自动识别结果不同。 */
  sourceOverridden: boolean
}

export interface ImportTemplateExportResult {
  /** 用户取消时为 `null`。 */
  path: string | null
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

/** 把已授权的 `.vault` 路径登记进密码库清单。 */
export interface LibraryAddInput {
  path: string
  alias?: string
}

export interface LibraryRemoveInput {
  path: string
}

export interface LibraryRenameInput {
  path: string
  alias: string
}

export interface VaultLibraryResult {
  vaultLibrary: VaultLibraryEntry[]
}

export interface LibraryRevealPathInput {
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
    exportImportTemplate(): Promise<Result<ImportTemplateExportResult>>
    createSafetyBackup(): Promise<Result<SafetyBackupResult>>
    close(): Promise<Result<void>>
    /** 密码库清单：只含路径、别名与时间戳，不含任何凭据内容。 */
    libraryList(): Promise<Result<VaultLibraryResult>>
    libraryAdd(input: LibraryAddInput): Promise<Result<VaultLibraryResult>>
    libraryRemove(input: LibraryRemoveInput): Promise<Result<VaultLibraryResult>>
    libraryRename(input: LibraryRenameInput): Promise<Result<VaultLibraryResult>>
    /** 在系统文件管理器中定位已知密码库文件。 */
    revealPath(input: LibraryRevealPathInput): Promise<Result<void>>
  }
  clipboard: {
    copy(input: CopyInput): Promise<Result<CopyResult>>
    clear(): Promise<Result<void>>
  }
  password: {
    generate(options: PasswordGeneratorOptions): Promise<Result<GeneratePasswordResult>>
  }
  backup: {
    /** 备份列表与自动备份状态（开关、触发延迟、下次备份时间）。 */
    list(): Promise<Result<BackupListResult>>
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
