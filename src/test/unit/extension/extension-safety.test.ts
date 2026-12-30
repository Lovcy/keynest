import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const EXTENSION_SOURCES = [
  'extension/popup.ts',
  'extension/content.ts',
  'extension/lib/bridge-client.ts',
  'extension/lib/content-script.ts',
  'extension/lib/fill-fields.ts',
  'extension/lib/inline-prompt.ts',
  'extension/lib/popup-controller.ts',
  'extension/lib/popup-view.ts',
  'extension/lib/save-validation.ts',
  'extension/lib/tab-target.ts'
]

function readSource(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), 'utf8')
}

/** 去掉注释，避免文档里对禁用项的说明被误判为实现。 */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
}

describe('扩展安全边界', () => {
  it('不持久化任何数据', () => {
    for (const path of EXTENSION_SOURCES) {
      const source = stripComments(readSource(path))
      expect(source, `${path} 不应使用本地存储`).not.toMatch(
        /chrome\.storage|localStorage|sessionStorage|indexedDB/
      )
    }
  })

  it('不写日志', () => {
    for (const path of EXTENSION_SOURCES) {
      expect(stripComments(readSource(path)), `${path} 不应写日志`).not.toMatch(
        /console\.(log|info|warn|error|debug)/
      )
    }
  })

  it('不发起远程请求', () => {
    for (const path of EXTENSION_SOURCES) {
      const source = stripComments(readSource(path))
      expect(source, `${path} 不应发起网络请求`).not.toMatch(
        /fetch\(|XMLHttpRequest|WebSocket|axios|EventSource/
      )
    }
  })

  it('只通过 Native Messaging 与页面通信', () => {
    for (const path of EXTENSION_SOURCES) {
      const source = stripComments(readSource(path))
      expect(source, `${path} 不应使用远程脚本`).not.toMatch(/eval\(|new Function\(/)
    }
  })

  it('页面内浮层的图标以内联 data URI 打包，不引用扩展 URL', () => {
    const source = readSource('extension/lib/inline-prompt.ts')
    expect(source).toMatch(/icon-48\.png\?inline/)
    expect(stripComments(source)).not.toMatch(/chrome-extension:\/\/|chrome\.runtime\.getURL/)
  })

  it('页面内浮层不承载密码字段', () => {
    const source = stripComments(readSource('extension/lib/inline-prompt.ts'))
    expect(source).not.toMatch(/type\s*=\s*['"]password['"]/)
  })
})
