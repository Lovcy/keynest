import type { AppSettings } from './types/settings'

export const APP_NAME = '钥匣 · KeyNest'
export const APP_ID = 'com.keynest.app'
export const VAULT_FILE_EXTENSION = '.vault'

export const DEFAULT_AUTO_LOCK_MINUTES = 15
export const DEFAULT_CLIPBOARD_CLEAR_SECONDS = 30
export const SAVE_DEBOUNCE_MS = 500
export const SESSION_TOUCH_THROTTLE_MS = 5_000
export const LOCK_FORCE_WAIT_MS = 2_000
export const RECENT_VAULTS_LIMIT = 5
export const SETTINGS_FILE_NAME = 'settings.json'
export const SETTINGS_MAX_BYTES = 64 * 1024
export const BACKUP_REMINDER_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000

export const DEFAULT_CATEGORY_NAMES = [
  '办公',
  '财务',
  '客服',
  '运营',
  '开发',
  '邮箱',
  '其他'
] as const

export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'system',
  openLastVaultOnStart: true,
  lastVaultPath: null,
  recentVaults: [],
  backupReminderEnabled: true,
  autoBackupEnabled: true
}
