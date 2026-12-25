const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS
const RELATIVE_DAY_LIMIT = 30

/** 最近使用时间只展示非敏感相对描述；空值或无效时间统一视为从未使用。 */
export function formatRelativeTime(value: string | null, now = Date.now()): string {
  if (!value) return '从未使用'
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return '从未使用'

  const elapsed = Math.max(0, now - time)
  if (elapsed < MINUTE_MS) return '刚刚'

  if (elapsed < HOUR_MS) {
    return `${Math.floor(elapsed / MINUTE_MS)}分钟前`
  }
  if (elapsed < DAY_MS) {
    return `${Math.floor(elapsed / HOUR_MS)}小时前`
  }

  const days = Math.floor(elapsed / DAY_MS)
  if (days < RELATIVE_DAY_LIMIT) return `${days}天前`

  const date = new Date(time)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** 创建时间只展示绝对日期；空值或无效时间统一显示占位符。 */
export function formatDate(value: string | null): string {
  if (!value) return '—'
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return '—'

  const date = new Date(time)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** 备份文件大小只用于展示，不参与任何判断。 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '-'
  if (bytes < 1024) return `${bytes} B`

  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  return `${value.toFixed(1)} ${units[unitIndex]}`
}
