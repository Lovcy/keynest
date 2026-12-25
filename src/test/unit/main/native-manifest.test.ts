import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BRIDGE_EXTENSION_ID, BRIDGE_MANIFEST_NAME } from '@shared/constants'
import { VaultError } from '../../../main/services/errors'
import {
  buildNativeManifest,
  manifestFilePath,
  NATIVE_MESSAGING_REGISTRY_KEYS,
  readNativeManifestRegistration,
  registerNativeManifest,
  unregisterNativeManifest,
  validateAllowedOrigins,
  writeNativeManifest
} from '../../../main/services/native-manifest'

const EXTENSION_ID = 'a'.repeat(32)
const VALID_ORIGIN = `chrome-extension://${EXTENSION_ID}/*`

let directory: string

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'keynest-manifest-'))
})

afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true })
})

describe('validateAllowedOrigins', () => {
  it('接受带路径段的正式扩展 ID', () => {
    expect(() => validateAllowedOrigins([VALID_ORIGIN])).not.toThrow()
    expect(() => validateAllowedOrigins([`edge-extension://${EXTENSION_ID}/*`])).not.toThrow()
  })

  it('拒绝通配符', () => {
    expect(() => validateAllowedOrigins(['*'])).toThrowError(VaultError)
    expect(() => validateAllowedOrigins(['chrome-extension://*'])).toThrowError(VaultError)
    expect(() => validateAllowedOrigins([`chrome-extension://${EXTENSION_ID}/*/*`])).toThrowError(
      VaultError
    )
  })

  it('拒绝非扩展 ID 与空值', () => {
    expect(() => validateAllowedOrigins(['https://example.com'])).toThrowError(VaultError)
    expect(() => validateAllowedOrigins(['chrome-extension://short'])).toThrowError(VaultError)
    expect(() => validateAllowedOrigins([''])).toThrowError(VaultError)
  })

  it('拒绝缺少路径段的裸扩展 ID', () => {
    // Chrome 把 allowed_origins 当 match pattern 解析，裸 ID 会报 "Empty path"。
    expect(() => validateAllowedOrigins([`chrome-extension://${EXTENSION_ID}`])).toThrowError(
      VaultError
    )
  })
})

describe('buildNativeManifest', () => {
  it('生成 stdio manifest', () => {
    const manifest = buildNativeManifest({
      manifestPath: join(directory, 'manifest.json'),
      hostPath: 'C:/Program Files/KeyNest/keynest.exe',
      allowedOrigins: [VALID_ORIGIN]
    })

    expect(manifest).toEqual({
      name: BRIDGE_MANIFEST_NAME,
      description: '钥匣 · KeyNest 本地凭据桥接',
      path: 'C:/Program Files/KeyNest/keynest.exe',
      type: 'stdio',
      allowed_origins: [VALID_ORIGIN]
    })
  })

  it('默认 allowed_origins 为正式扩展 ID', () => {
    const manifest = buildNativeManifest({
      manifestPath: join(directory, 'manifest.json'),
      hostPath: 'C:/keynest.exe'
    })
    expect(manifest.allowed_origins).toEqual([`chrome-extension://${BRIDGE_EXTENSION_ID}/*`])
  })

  it('拒绝含通配符的白名单', () => {
    expect(() =>
      buildNativeManifest({
        manifestPath: join(directory, 'manifest.json'),
        hostPath: 'C:/keynest.exe',
        allowedOrigins: ['*']
      })
    ).toThrowError(VaultError)
  })
})

describe('writeNativeManifest', () => {
  it('写入 manifest 文件并返回路径', async () => {
    const manifestPath = manifestFilePath(directory)
    const written = await writeNativeManifest({
      manifestPath,
      hostPath: 'C:/keynest.exe',
      allowedOrigins: [VALID_ORIGIN]
    })

    expect(written).toBe(manifestPath)
    const parsed = JSON.parse(await fs.readFile(manifestPath, 'utf8'))
    expect(parsed.name).toBe(BRIDGE_MANIFEST_NAME)
    expect(parsed.type).toBe('stdio')
  })
})

describe('注册表注册与卸载', () => {
  it('注册时写入 Chrome 与 Edge 的注册表项', async () => {
    const run = vi.fn(async () => undefined)
    await registerNativeManifest('C:/KeyNest/manifest.json', { run, platform: 'win32' })

    expect(run).toHaveBeenCalledTimes(2)
    expect(run).toHaveBeenNthCalledWith(1, 'reg', [
      'add',
      NATIVE_MESSAGING_REGISTRY_KEYS[0],
      '/ve',
      '/t',
      'REG_SZ',
      '/d',
      'C:/KeyNest/manifest.json',
      '/f'
    ])
    expect(run).toHaveBeenNthCalledWith(2, 'reg', [
      'add',
      NATIVE_MESSAGING_REGISTRY_KEYS[1],
      '/ve',
      '/t',
      'REG_SZ',
      '/d',
      'C:/KeyNest/manifest.json',
      '/f'
    ])
  })

  it('卸载时删除两个注册表项', async () => {
    const run = vi.fn(async () => undefined)
    await unregisterNativeManifest({ run, platform: 'win32' })

    expect(run).toHaveBeenCalledTimes(2)
    expect(run).toHaveBeenNthCalledWith(1, 'reg', [
      'delete',
      NATIVE_MESSAGING_REGISTRY_KEYS[0],
      '/f'
    ])
    expect(run).toHaveBeenNthCalledWith(2, 'reg', [
      'delete',
      NATIVE_MESSAGING_REGISTRY_KEYS[1],
      '/f'
    ])
  })

  it('非 Windows 平台不执行注册表操作', async () => {
    const run = vi.fn(async () => undefined)
    await registerNativeManifest('C:/KeyNest/manifest.json', { run, platform: 'darwin' })
    await unregisterNativeManifest({ run, platform: 'darwin' })
    expect(run).not.toHaveBeenCalled()
  })

  it('卸载时单个注册表项删除失败不阻止另一个', async () => {
    const run = vi
      .fn()
      .mockRejectedValueOnce(new Error('not found'))
      .mockResolvedValueOnce(undefined)

    await expect(unregisterNativeManifest({ run, platform: 'win32' })).resolves.toBeUndefined()
    expect(run).toHaveBeenCalledTimes(2)
  })
})

describe('readNativeManifestRegistration', () => {
  it('两个注册表项都存在时返回均已注册', async () => {
    const run = vi.fn(async () => undefined)

    await expect(readNativeManifestRegistration({ run, platform: 'win32' })).resolves.toEqual({
      chrome: true,
      edge: true
    })
    expect(run).toHaveBeenNthCalledWith(1, 'reg', [
      'query',
      NATIVE_MESSAGING_REGISTRY_KEYS[0],
      '/ve'
    ])
    expect(run).toHaveBeenNthCalledWith(2, 'reg', [
      'query',
      NATIVE_MESSAGING_REGISTRY_KEYS[1],
      '/ve'
    ])
  })

  it('单个注册表项缺失时只标记对应浏览器未注册', async () => {
    const run = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('not found'))

    await expect(readNativeManifestRegistration({ run, platform: 'win32' })).resolves.toEqual({
      chrome: true,
      edge: false
    })
  })

  it('非 Windows 平台不查询注册表', async () => {
    const run = vi.fn(async () => undefined)

    await expect(readNativeManifestRegistration({ run, platform: 'darwin' })).resolves.toEqual({
      chrome: false,
      edge: false
    })
    expect(run).not.toHaveBeenCalled()
  })
})
