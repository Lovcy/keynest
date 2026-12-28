/**
 * 可选网址的规范化与校验。
 * 空字符串合法；非空时补全 https:// 后只接受 HTTP/HTTPS，并拒绝内嵌登录凭据。
 */
const MAX_URL_LENGTH = 2048

function hasForbiddenScheme(value: string): boolean {
  return /^(javascript|data|file|mailto|vbscript|blob):/i.test(value)
}

/**
 * 返回规范化后的网址；空字符串返回 ''，非法网址返回 null。
 */
export function normalizeOptionalUrl(input: string): string | null {
  const trimmed = input.trim()
  if (trimmed === '') return ''
  if (trimmed.length > MAX_URL_LENGTH) return null
  if (hasForbiddenScheme(trimmed)) return null

  let candidate: string
  if (/^https?:\/\//i.test(trimmed)) {
    candidate = trimmed
  } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    return null
  } else {
    candidate = `https://${trimmed}`
  }

  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    return null
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  if (parsed.hostname === '') return null
  if (parsed.username !== '' || parsed.password !== '') return null
  if (parsed.href.length > MAX_URL_LENGTH) return null
  return parsed.href
}

/** 摘要只展示 host（含端口），不展示路径、查询或内嵌凭据。 */
export function getUrlHost(input: string): string {
  const normalized = normalizeOptionalUrl(input)
  if (!normalized) return ''
  try {
    return new URL(normalized).host
  } catch {
    return ''
  }
}

/**
 * 导入冲突判定键：忽略协议/host 大小写、末尾斜杠、query、hash 与 `www.` 前缀，
 * 保留端口与路径。空值或非法网址返回 null。
 */
export function canonicalUrlKey(input: string): string | null {
  const normalized = normalizeOptionalUrl(input)
  if (!normalized) return null

  let parsed: URL
  try {
    parsed = new URL(normalized)
  } catch {
    return null
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^www\./, '')
  if (hostname === '') return null
  const port = parsed.port === '' ? '' : `:${parsed.port}`
  const path = parsed.pathname.replace(/\/+$/, '') || '/'
  return `${parsed.protocol.toLowerCase()}//${hostname}${port}${path}`
}
