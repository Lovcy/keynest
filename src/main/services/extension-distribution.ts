import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BRIDGE_EXTENSION_ID } from '@shared/constants'
import type { ExtensionHostRegistration, ExtensionInfo } from '@shared/types/ipc'

export interface ExtensionDirInput {
  /** 是否运行在打包产物中。 */
  isPackaged: boolean
  /** 打包产物的 resources 目录。 */
  resourcesPath: string
  /** 开发态的应用根目录（仓库根）。 */
  appPath: string
}

/**
 * 解析随应用分发的扩展目录。
 *
 * 打包版由 electron-builder 的 extraResources 复制到 `resources/extension`，
 * 位于 asar 之外，Chrome 才能作为已解压扩展加载；开发态使用仓库根 `dist-extension`。
 */
export function resolveExtensionDir(input: ExtensionDirInput): string {
  return input.isPackaged
    ? join(input.resourcesPath, 'extension')
    : join(input.appPath, 'dist-extension')
}

/** 扩展清单的绝对路径；是否存在由调用方检查。 */
export function extensionManifestPath(extensionDir: string): string {
  return join(extensionDir, 'manifest.json')
}

export interface ExtensionInfoInput {
  extensionDir: string
  /** `manifest.json` 是否存在。 */
  manifestExists: boolean
  hostRegistered: ExtensionHostRegistration
}

/**
 * 读取扩展 manifest 中的版本。
 *
 * 版本由构建时从 package.json 注入，因此这里读到的就是应用版本；
 * 清单缺失、不是 JSON 或没有版本字段时返回 null。
 */
export function readExtensionVersion(manifestPath: string): string | null {
  try {
    const parsed = JSON.parse(readFileSync(manifestPath, 'utf8')) as { version?: unknown }
    return typeof parsed.version === 'string' && parsed.version !== '' ? parsed.version : null
  } catch {
    return null
  }
}

/** 组装给渲染进程的只读扩展信息；不包含任何凭据内容。 */
export function buildExtensionInfo(options: ExtensionInfoInput): ExtensionInfo {
  return {
    extensionDir: options.extensionDir,
    available: options.manifestExists,
    extensionId: BRIDGE_EXTENSION_ID,
    version: options.manifestExists
      ? readExtensionVersion(extensionManifestPath(options.extensionDir))
      : null,
    hostRegistered: options.hostRegistered
  }
}
