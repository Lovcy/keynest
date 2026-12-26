import { readFile } from 'node:fs/promises'
import type { App } from 'electron'

export type CspFailureReason =
  | 'missing'
  | 'default-src'
  | 'script'
  | 'connect'
  | 'object'
  | 'base-uri'
  | 'form-action'
  | 'frame-ancestors'

export type CspValidationResult = { ok: true } | { ok: false; reason: CspFailureReason }

export interface ApplicationMenuAdapter {
  setApplicationMenu(menu: null): void
}

const REQUIRED_DIRECTIVES: Record<string, CspFailureReason> = {
  'connect-src': 'connect',
  'object-src': 'object',
  'base-uri': 'base-uri',
  'form-action': 'form-action',
  'frame-ancestors': 'frame-ancestors'
}

function extractCsp(html: string): string | null {
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0]
    if (!/http-equiv\s*=\s*["']Content-Security-Policy["']/i.test(tag)) continue
    const content =
      /content\s*=\s*"([^"]*)"/i.exec(tag)?.[1] ?? /content\s*=\s*'([^']*)'/i.exec(tag)?.[1]
    if (content) return content
  }
  return null
}

function parseDirectives(content: string): Map<string, string> {
  const directives = new Map<string, string>()
  for (const part of content.split(';')) {
    const [name, ...values] = part.trim().split(/\s+/)
    if (!name) continue
    directives.set(name.toLowerCase(), values.join(' ').toLowerCase())
  }
  return directives
}

export function validateCspHtml(html: string): CspValidationResult {
  const content = extractCsp(html)
  if (!content) return { ok: false, reason: 'missing' }

  const directives = parseDirectives(content)
  const defaultSrc = directives.get('default-src')
  if (defaultSrc !== "'self'") return { ok: false, reason: 'default-src' }

  const scriptSrc = directives.get('script-src')
  if (!scriptSrc) return { ok: false, reason: 'script' }
  if (scriptSrc !== "'self'") return { ok: false, reason: 'script' }

  for (const [directive, reason] of Object.entries(REQUIRED_DIRECTIVES)) {
    if (directives.get(directive) !== "'none'") {
      return { ok: false, reason }
    }
  }

  return { ok: true }
}

/** 打包环境移除应用菜单，避免暴露 DevTools 与重新加载入口。 */
export function configureApplicationMenu(isPackaged: boolean, menu: ApplicationMenuAdapter): void {
  if (isPackaged) menu.setApplicationMenu(null)
}

export async function validateRendererCspFile(filePath: string): Promise<CspValidationResult> {
  try {
    return validateCspHtml(await readFile(filePath, 'utf8'))
  } catch {
    return { ok: false, reason: 'missing' }
  }
}

/** 应用级安全加固：拒绝导航、窗口、webview、权限与远程内容。
 * 清单见 TECHNICAL_DESIGN.md §11.1。
 */
export function applySecurityPolicy(app: App): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event) => event.preventDefault())
    contents.on('will-redirect', (event) => event.preventDefault())
    contents.on('will-attach-webview', (event) => event.preventDefault())

    contents.session.setPermissionRequestHandler((_webContents, _permission, callback) => {
      callback(false)
    })
    contents.session.setPermissionCheckHandler(() => false)
  })
}
