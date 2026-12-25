import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BRIDGE_EXTENSION_ID } from '@shared/constants'
import {
  buildExtensionInfo,
  extensionManifestPath,
  resolveExtensionDir
} from '../../../main/services/extension-distribution'

describe('resolveExtensionDir', () => {
  it('打包版取 resources/extension', () => {
    const dir = resolveExtensionDir({
      isPackaged: true,
      resourcesPath: join('C:', 'Program Files', 'KeyNest', 'resources'),
      appPath: join('C:', 'repo')
    })

    expect(dir).toBe(join('C:', 'Program Files', 'KeyNest', 'resources', 'extension'))
  })

  it('开发态取仓库根 dist-extension', () => {
    const dir = resolveExtensionDir({
      isPackaged: false,
      resourcesPath: join('C:', 'electron', 'resources'),
      appPath: join('C:', 'repo')
    })

    expect(dir).toBe(join('C:', 'repo', 'dist-extension'))
  })
})

describe('extensionManifestPath', () => {
  it('拼接 manifest.json', () => {
    expect(extensionManifestPath(join('C:', 'repo', 'dist-extension'))).toBe(
      join('C:', 'repo', 'dist-extension', 'manifest.json')
    )
  })
})

describe('buildExtensionInfo', () => {
  it('可用时返回目录、固定扩展 ID 与注册状态', () => {
    const info = buildExtensionInfo({
      extensionDir: join('C:', 'repo', 'dist-extension'),
      manifestExists: true,
      hostRegistered: { chrome: true, edge: false }
    })

    expect(info).toEqual({
      extensionDir: join('C:', 'repo', 'dist-extension'),
      available: true,
      extensionId: BRIDGE_EXTENSION_ID,
      hostRegistered: { chrome: true, edge: false }
    })
  })

  it('目录不可用时 available 为 false，仍返回路径', () => {
    const info = buildExtensionInfo({
      extensionDir: join('C:', 'repo', 'dist-extension'),
      manifestExists: false,
      hostRegistered: { chrome: false, edge: false }
    })

    expect(info.available).toBe(false)
    expect(info.extensionDir).toBe(join('C:', 'repo', 'dist-extension'))
  })

  it('返回字段只包含扩展信息，不含凭据字段', () => {
    const info = buildExtensionInfo({
      extensionDir: join('C:', 'repo', 'dist-extension'),
      manifestExists: true,
      hostRegistered: { chrome: true, edge: true }
    })

    expect(Object.keys(info).sort()).toEqual([
      'available',
      'extensionDir',
      'extensionId',
      'hostRegistered'
    ])
  })
})
