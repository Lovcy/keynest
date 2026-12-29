import type { AppSettings } from './types/settings'

export const APP_NAME = '钥匣 · KeyNest'
export const APP_ID = 'com.keynest.app'
export const VAULT_FILE_EXTENSION = '.vault'

export const DEFAULT_AUTO_LOCK_MINUTES = 15
export const DEFAULT_CLIPBOARD_CLEAR_SECONDS = 30

/** 页面底色：渲染层 token 与主进程窗口背景共用，避免深色启动白帧。 */
export const THEME_BACKGROUND_COLORS = {
  light: '#F7F5F0',
  dark: '#181511'
} as const
export const SAVE_DEBOUNCE_MS = 500
export const SESSION_TOUCH_THROTTLE_MS = 5_000
export const LOCK_FORCE_WAIT_MS = 2_000
export const RECENT_VAULTS_LIMIT = 5
/** 密码库清单条目上限；防止 settings.json 无界增长。 */
export const VAULT_LIBRARY_LIMIT = 50
export const SETTINGS_FILE_NAME = 'settings.json'
export const SETTINGS_MAX_BYTES = 64 * 1024
export const BACKUP_REMINDER_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000

/** 第三方明文导入的文件大小上限（字节）。 */
export const EXTERNAL_IMPORT_MAX_BYTES = 64 * 1024 * 1024
/** 第三方明文导入的数据行上限。 */
export const EXTERNAL_IMPORT_MAX_ROWS = 20_000
/** 第三方导入接受的文件扩展名。 */
export const EXTERNAL_IMPORT_EXTENSION = '.csv'

/** 浏览器桥接协议版本；host 与扩展必须一致。v2 起 GET_FILL_DATA 必须携带 origin。 */
export const BRIDGE_PROTOCOL_VERSION = 2
/** Native Messaging host 名称，同时用作 manifest 文件名与注册表项名。 */
export const BRIDGE_MANIFEST_NAME = 'com.keynest.app.bridge'
/** 钥匣浏览器扩展的固定 ID，由 extension/public/manifest.json 的 key 推导。 */
export const BRIDGE_EXTENSION_ID = 'mielldfebdgoddhhejpplibmmkooaink'
/** 允许连接 host 的来源；阶段 5 起为钥匣扩展的固定 ID。 */
export const BRIDGE_ALLOWED_ORIGINS: readonly string[] = [
  // Chrome 把 allowed_origins 当 match pattern 解析，必须带路径段，否则报 "Empty path"。
  `chrome-extension://${BRIDGE_EXTENSION_ID}/*`
]
/** 桥接单条消息上限（字节）。 */
export const BRIDGE_MAX_MESSAGE_BYTES = 64 * 1024
/** 桥接每秒允许的最大消息数。 */
export const BRIDGE_MAX_MESSAGES_PER_SECOND = 30
/** 单条匹配凭据随附的账号项摘要上限；超出部分由 itemCount 体现。 */
export const BRIDGE_MATCH_ITEMS_LIMIT = 10
/** 桥接等待主实例响应的超时（毫秒）。 */
export const BRIDGE_RESPONSE_TIMEOUT_MS = 5_000
/** 主实例在 userData 下发布的桥接连接信息文件名。 */
export const BRIDGE_INFO_FILE_NAME = 'bridge.json'
/** 覆盖 bridge.json 路径的环境变量；供 E2E 与便携场景使用。 */
export const BRIDGE_INFO_PATH_ENV = 'KEYNEST_BRIDGE_INFO_PATH'

export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'system',
  homeViewMode: 'list',
  openLastVaultOnStart: true,
  lastVaultPath: null,
  recentVaults: [],
  vaultLibrary: [],
  backupReminderEnabled: true,
  autoBackupEnabled: true,
  closeToTray: true
}
