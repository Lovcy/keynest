import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function readSource(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), 'utf8')
}

/** 去掉注释，避免文档里对禁用项的说明被误判为实现。 */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
}

const BRIDGE_SOURCES = [
  'src/main/services/browser-bridge.ts',
  'src/main/services/browser-save-bridge.ts',
  'src/main/services/bridge-server.ts',
  'src/main/services/native-manifest.ts',
  'src/main/native-host/index.ts',
  'src/main/native-host/detect.ts',
  'src/shared/site-matching.ts',
  'src/shared/bridge-protocol.ts'
]

describe('浏览器桥接安全边界', () => {
  it('桥接源码不发起网络请求', () => {
    for (const path of BRIDGE_SOURCES) {
      const source = stripComments(readSource(path))
      for (const pattern of [
        /fetch\(/,
        /XMLHttpRequest/,
        /WebSocket/,
        /axios/,
        /EventSource/,
        /\bnet\.connect\(/
      ]) {
        expect(source, `${path} 不应包含 ${pattern}`).not.toMatch(pattern)
      }
    }
  })

  it('桥接源码不写日志', () => {
    for (const path of BRIDGE_SOURCES) {
      const source = stripComments(readSource(path))
      expect(source, `${path} 不应写日志`).not.toMatch(
        /logger|logEvent|console\.(log|info|warn|error)/
      )
    }
  })

  it('桥接源码不持久化到本地存储', () => {
    for (const path of BRIDGE_SOURCES) {
      const source = stripComments(readSource(path))
      expect(source, `${path} 不应使用本地存储`).not.toMatch(
        /localStorage|sessionStorage|indexedDB/
      )
    }
  })

  it('桥接源码不记录 origin 或凭据字段', () => {
    for (const path of BRIDGE_SOURCES) {
      const source = stripComments(readSource(path))
      for (const field of ['origin', 'username', 'password', 'notes', 'passwordHistory']) {
        expect(
          source.includes(`logger`) && source.includes(field),
          `${path} 不应把 ${field} 写进日志`
        ).toBe(false)
      }
    }
  })

  it('保存委派不把提交内容写入日志或文件', () => {
    for (const path of [
      'src/main/services/browser-save-bridge.ts',
      'src/main/services/browser-bridge.ts'
    ]) {
      const source = stripComments(readSource(path))
      expect(source, `${path} 不应写日志`).not.toMatch(
        /logger|logEvent|console\.(log|info|warn|error)/
      )
      expect(source, `${path} 不应落盘`).not.toMatch(/writeFile|appendFile|createWriteStream/)
    }
  })

  it('host 不申请单实例锁也不创建窗口', () => {
    const source = stripComments(readSource('src/main/native-host/index.ts'))
    expect(source).not.toMatch(/requestSingleInstanceLock/)
    expect(source).not.toMatch(/BrowserWindow/)
  })

  it('站点匹配不使用 endsWith 或子域继承', () => {
    const source = stripComments(readSource('src/shared/site-matching.ts'))
    expect(source).not.toMatch(/endsWith/)
  })
})
