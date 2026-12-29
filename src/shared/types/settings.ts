import type { IsoDateTime } from './common'

export type ThemeMode = 'light' | 'dark' | 'system'

/** 解析后的生效主题，只有浅/深两种。 */
export type ResolvedTheme = 'light' | 'dark'

/** 首页凭据列表的展示模式。 */
export type CredentialViewMode = 'grid' | 'list'

export interface WindowBounds {
  width: number
  height: number
  x?: number
  y?: number
}

/**
 * 密码库清单条目：只含非敏感元数据，不含任何凭据内容。
 * `alias` 是用户本地显示名，明文存储，用于未解锁时也能识别密码库。
 */
export interface VaultLibraryEntry {
  /** 规范化后的绝对路径。 */
  path: string
  /** 用户本地显示名；null 表示未设置，回退到密码库名称或文件名。 */
  alias: string | null
  addedAt: IsoDateTime
  lastOpenedAt: IsoDateTime | null
}

/** 应用级设置：只允许非敏感数据。 */
export interface AppSettings {
  theme: ThemeMode
  /** 首页网格/列表视图偏好；全局记忆，重启后恢复。 */
  homeViewMode: CredentialViewMode
  openLastVaultOnStart: boolean
  lastVaultPath: string | null
  recentVaults: string[]
  /** 密码库清单；只含路径、别名与时间戳。 */
  vaultLibrary: VaultLibraryEntry[]
  windowBounds?: WindowBounds
  backupReminderEnabled: boolean
  /** 保存后延迟生成自动备份；只存开关，不含备份路径或密码。 */
  autoBackupEnabled: boolean
  /** 关闭窗口时隐藏到托盘而非退出；只存行为偏好，不含敏感数据。 */
  closeToTray: boolean
}
