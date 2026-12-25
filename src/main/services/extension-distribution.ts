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

/** 组装给渲染进程的只读扩展信息；不包含任何凭据内容。 */
export function buildExtensionInfo(options: ExtensionInfoInput): ExtensionInfo {
  return {
    extensionDir: options.extensionDir,
    available: options.manifestExists,
    extensionId: BRIDGE_EXTENSION_ID,
    hostRegistered: options.hostRegistered
  }
}
