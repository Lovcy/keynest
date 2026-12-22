import { join } from 'node:path'
import type { WebPreferences } from 'electron'

/** Electron 安全基线：任何新窗口都必须继承。见 TECHNICAL_DESIGN.md §11.1。 */
export const WINDOW_SECURITY_DEFAULTS = {
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  nodeIntegrationInWorker: false,
  webSecurity: true,
  allowRunningInsecureContent: false
} as const

export function buildWebPreferences(preloadPath: string, isPackaged: boolean): WebPreferences {
  return {
    ...WINDOW_SECURITY_DEFAULTS,
    preload: preloadPath,
    devTools: !isPackaged
  }
}

/** 开发与打包布局都从 main 目录回退两级到项目根目录下的 resources。 */
export function resolveWindowIconPath(baseDir: string): string {
  return join(baseDir, '../../resources/icon.png')
}
