/**
 * 站点来源与凭据网址的匹配规则（纯函数）。
 *
 * 只在 scheme 相等、hostname 精确相等且有效端口相等时判定匹配：
 * 不使用 endsWith，也不做子域继承，避免 example.com.evil.test、evil-example.com
 * 与 IDN 同形异义字造成的误匹配。
 *
 * IDN 转换依赖全局 WHATWG URL（Node 与浏览器行为一致），因此本模块不引入 Node API。
 */
import type { Credential } from './types/vault'
import { normalizeOptionalUrl } from './url'

const DEFAULT_PORTS: Record<string, number> = { 'http:': 80, 'https:': 443 }

export interface SiteOrigin {
  scheme: 'http' | 'https'
  hostname: string
  port: number
}

/** 主机名规范化：小写、去末尾点、IDN 转 ASCII；无法解析时返回空字符串。 */
export function normalizeHostname(hostname: string): string {
  const trimmed = hostname.trim().replace(/\.+$/, '').toLowerCase()
  if (trimmed === '') return ''
  try {
    return new URL(`http://${trimmed}`).hostname.toLowerCase()
  } catch {
    return ''
  }
}

function parseHttpUrl(input: string, options: { allowPath: boolean }): SiteOrigin | null {
  let parsed: URL
  try {
    parsed = new URL(input)
  } catch {
    return null
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  if (parsed.username !== '' || parsed.password !== '') return null
  if (
    !options.allowPath &&
    (parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '')
  ) {
    return null
  }

  const hostname = normalizeHostname(parsed.hostname)
  if (hostname === '') return null

  return {
    scheme: parsed.protocol === 'https:' ? 'https' : 'http',
    hostname,
    port: parsed.port === '' ? (DEFAULT_PORTS[parsed.protocol] ?? 0) : Number(parsed.port)
  }
}

/** 把站点来源解析为 scheme、hostname 与有效端口；含路径、查询或片段时返回 null。 */
export function parseOrigin(input: string): SiteOrigin | null {
  const trimmed = input.trim()
  if (trimmed === '') return null
  return parseHttpUrl(trimmed, { allowPath: false })
}

/** 凭据网址允许带路径；空字符串或非法网址返回 null。 */
function parseCredentialUrl(url: string): SiteOrigin | null {
  const normalized = normalizeOptionalUrl(url)
  if (!normalized) return null
  return parseHttpUrl(normalized, { allowPath: true })
}

/** 凭据网址与站点来源是否精确匹配。 */
export function isSiteMatch(credentialUrl: string, origin: string | SiteOrigin): boolean {
  const site = typeof origin === 'string' ? parseOrigin(origin) : origin
  if (!site) return false

  const credential = parseCredentialUrl(credentialUrl)
  if (!credential) return false

  return (
    credential.scheme === site.scheme &&
    credential.hostname === site.hostname &&
    credential.port === site.port
  )
}

function byLastUsedThenName<T extends Pick<Credential, 'name' | 'lastUsedAt'>>(a: T, b: T): number {
  const left = a.lastUsedAt ? Date.parse(a.lastUsedAt) : Number.NEGATIVE_INFINITY
  const right = b.lastUsedAt ? Date.parse(b.lastUsedAt) : Number.NEGATIVE_INFINITY
  if (left !== right) return right - left
  if (a.name < b.name) return -1
  if (a.name > b.name) return 1
  return 0
}

/**
 * 从凭据列表中筛选匹配当前站点的凭据，按最近使用时间倒序、再按名称升序返回。
 * 返回新数组，不修改传入列表。
 */
export function matchCredentials<T extends Pick<Credential, 'url' | 'name' | 'lastUsedAt'>>(
  credentials: readonly T[],
  origin: string | SiteOrigin
): T[] {
  const site = typeof origin === 'string' ? parseOrigin(origin) : origin
  if (!site) return []

  return credentials
    .filter((credential) => isSiteMatch(credential.url, site))
    .sort(byLastUsedThenName)
}
