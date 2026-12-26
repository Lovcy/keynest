export type ThemeMode = 'light' | 'system'

export interface WindowBounds {
  width: number
  height: number
  x?: number
  y?: number
}

/** 应用级设置：只允许非敏感数据。 */
export interface AppSettings {
  theme: ThemeMode
  openLastVaultOnStart: boolean
  lastVaultPath: string | null
  recentVaults: string[]
  windowBounds?: WindowBounds
  backupReminderEnabled: boolean
  /** 保存后延迟生成自动备份；只存开关，不含备份路径或密码。 */
  autoBackupEnabled: boolean
}
