/**
 * 目标标签页解析。
 *
 * popup 正常由工具栏图标打开，活动标签页就是用户当前页面；
 * 自动 E2E 与手动在标签页里打开 popup.html 时，活动标签页是 popup 自己，
 * 因此回退到第一个 http(s) 标签页。
 */
export interface TabInfo {
  id?: number
  url?: string
  active?: boolean
}

function isHttpUrl(url: string | undefined): boolean {
  return url !== undefined && (url.startsWith('http://') || url.startsWith('https://'))
}

/**
 * 选出要查询的标签页：优先活动的 http(s) 标签页，否则取第一个 http(s) 标签页。
 */
export function pickTargetTab(tabs: readonly TabInfo[]): TabInfo | null {
  const httpTabs = tabs.filter((tab) => isHttpUrl(tab.url))
  if (httpTabs.length === 0) return null
  return httpTabs.find((tab) => tab.active === true) ?? httpTabs[0]
}

/**
 * 取标签页的 origin（scheme + host + port）。非 http(s) 或无法解析时返回 null。
 */
export function originOf(url: string | undefined): string | null {
  if (!isHttpUrl(url)) return null
  try {
    return new URL(url as string).origin
  } catch {
    return null
  }
}
