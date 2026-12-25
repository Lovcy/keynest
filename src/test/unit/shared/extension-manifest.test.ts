import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BRIDGE_ALLOWED_ORIGINS, BRIDGE_EXTENSION_ID } from '@shared/constants'
import { applyManifestVersion } from '../../../../vite.extension.config'

const MANIFEST_PATH = resolve('extension/public/manifest.json')
const BUILT_MANIFEST_PATH = resolve('dist-extension/manifest.json')
const PACKAGE_PATH = resolve('package.json')

interface ExtensionManifest {
  manifest_version?: number
  version?: string
  key?: string
  permissions?: unknown
  host_permissions?: unknown
  content_scripts?: unknown
  externally_connectable?: unknown
  icons?: Record<string, string>
  action?: { default_popup?: string; default_icon?: Record<string, string> }
}

function readManifest(): ExtensionManifest {
  return JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as ExtensionManifest
}

function packageVersion(): string {
  return (JSON.parse(readFileSync(PACKAGE_PATH, 'utf8')) as { version: string }).version
}

/** 与 scripts/extension-id.mjs 保持同一套推导规则。 */
function extensionIdFromKey(key: string): string {
  const hex = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32)
  return [...hex].map((char) => String.fromCharCode(97 + Number.parseInt(char, 16))).join('')
}

describe('扩展 manifest 契约', () => {
  it('是 Manifest V3，且模板不写死版本', () => {
    const manifest = readManifest()

    expect(manifest.manifest_version).toBe(3)
    // 版本单一来源是 package.json：模板里写死会让应用与扩展版本各自维护。
    expect(manifest.version).toBeUndefined()
  })

  it('构建时把 package.json 版本注入 manifest', () => {
    const injected = JSON.parse(applyManifestVersion('{"manifest_version":3}', '1.2.3')) as {
      version?: string
    }

    expect(injected.version).toBe('1.2.3')
  })

  it('构建产物的 manifest 版本与 package.json 一致', () => {
    if (!existsSync(BUILT_MANIFEST_PATH)) return

    const built = JSON.parse(readFileSync(BUILT_MANIFEST_PATH, 'utf8')) as ExtensionManifest

    expect(built.version).toBe(packageVersion())
  })

  it('权限只包含 nativeMessaging 与 scripting', () => {
    expect(readManifest().permissions).toEqual(['nativeMessaging', 'scripting'])
  })

  it('主机权限只包含 http 与 https 全站点', () => {
    expect(readManifest().host_permissions).toEqual(['http://*/*', 'https://*/*'])
  })

  it('不声明静态 content script 与外部可连接', () => {
    const manifest = readManifest()

    expect(manifest.content_scripts).toBeUndefined()
    expect(manifest.externally_connectable).toBeUndefined()
  })

  it('popup 指向 popup.html', () => {
    expect(readManifest().action?.default_popup).toBe('popup.html')
  })

  it('声明 16/32/48/128 图标且文件存在', () => {
    const icons = readManifest().icons ?? {}

    expect(Object.keys(icons).sort()).toEqual(['128', '16', '32', '48'])
    for (const path of Object.values(icons)) {
      expect(existsSync(resolve('extension/public', path))).toBe(true)
    }
  })

  it('工具栏图标指向 16 与 32 图标', () => {
    expect(readManifest().action?.default_icon).toEqual({
      '16': 'icons/icon-16.png',
      '32': 'icons/icon-32.png'
    })
  })

  it('固定 key 推导出的扩展 ID 与白名单一致', () => {
    const key = readManifest().key
    expect(typeof key).toBe('string')

    const id = extensionIdFromKey(key ?? '')
    expect(id).toBe(BRIDGE_EXTENSION_ID)
    expect(BRIDGE_ALLOWED_ORIGINS).toEqual([`chrome-extension://${id}/*`])
  })

  it('扩展 ID 是 32 位 a–p', () => {
    expect(BRIDGE_EXTENSION_ID).toMatch(/^[a-p]{32}$/)
  })
})
