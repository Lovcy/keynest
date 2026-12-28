import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BRIDGE_EXTENSION_ID } from '@shared/constants'
import {
  buildExtensionInfo,
  extensionManifestPath,
  readExtensionVersion,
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
      version: null,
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
      'hostRegistered',
      'version'
    ])
  })
})

describe('readExtensionVersion', () => {
  let directory: string

  beforeEach(async () => {
    directory = await fs.mkdtemp(join(tmpdir(), 'keynest-ext-version-'))
  })

  afterEach(async () => {
    await fs.rm(directory, { recursive: true, force: true })
  })

  it('读出 manifest 中的版本', async () => {
    const path = join(directory, 'manifest.json')
    await fs.writeFile(path, JSON.stringify({ manifest_version: 3, version: '0.2.0' }))

    expect(readExtensionVersion(path)).toBe('0.2.0')
  })

  it('清单缺失时返回 null', () => {
    expect(readExtensionVersion(join(directory, 'missing.json'))).toBeNull()
  })

  it('清单不是 JSON 时返回 null', async () => {
    const path = join(directory, 'manifest.json')
    await fs.writeFile(path, '{not json')

    expect(readExtensionVersion(path)).toBeNull()
  })

  it('缺少版本字段时返回 null', async () => {
    const path = join(directory, 'manifest.json')
    await fs.writeFile(path, JSON.stringify({ manifest_version: 3 }))

    expect(readExtensionVersion(path)).toBeNull()
  })

  it('版本为空字符串时返回 null', async () => {
    const path = join(directory, 'manifest.json')
    await fs.writeFile(path, JSON.stringify({ version: '' }))

    expect(readExtensionVersion(path)).toBeNull()
  })

  it('buildExtensionInfo 从清单读出版本', async () => {
    await fs.writeFile(
      extensionManifestPath(directory),
      JSON.stringify({ manifest_version: 3, version: '0.2.0' })
    )

    const info = buildExtensionInfo({
      extensionDir: directory,
      manifestExists: true,
      hostRegistered: { chrome: true, edge: true }
    })

    expect(info.version).toBe('0.2.0')
  })
})
