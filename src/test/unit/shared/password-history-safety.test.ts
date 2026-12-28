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

const HISTORY_SOURCE = 'src/shared/password-history.ts'
const PANEL_SOURCE = 'src/renderer/src/components/credentials/PasswordHistoryPanel.tsx'

describe('密码历史安全边界', () => {
  it('历史逻辑与面板不发起网络请求', () => {
    for (const file of [HISTORY_SOURCE, PANEL_SOURCE]) {
      const source = stripComments(readSource(file))
      for (const pattern of [/fetch\(/, /XMLHttpRequest/, /WebSocket/, /axios/, /EventSource/]) {
        expect(source).not.toMatch(pattern)
      }
    }
  })

  it('历史逻辑与面板不写日志', () => {
    for (const file of [HISTORY_SOURCE, PANEL_SOURCE]) {
      const source = stripComments(readSource(file))
      expect(source).not.toMatch(/logger|logEvent|console\.(log|info|warn|error)/)
    }
  })

  it('历史逻辑与面板不持久化到本地存储', () => {
    for (const file of [HISTORY_SOURCE, PANEL_SOURCE]) {
      const source = stripComments(readSource(file))
      expect(source).not.toMatch(/localStorage|sessionStorage|indexedDB|writeFile/)
    }
  })

  it('历史逻辑不依赖 Node 或 Electron', () => {
    const source = stripComments(readSource(HISTORY_SOURCE))
    expect(source).not.toMatch(/from 'node:|require\(|electron/)
  })

  it('摘要界面不展示历史密码', () => {
    const summarySurfaces = [
      'src/renderer/src/routes/HomePage.tsx',
      'src/renderer/src/components/credentials/CredentialCard.tsx',
      'src/renderer/src/components/transfer/ImportPanel.tsx'
    ]
    for (const file of summarySurfaces) {
      const source = stripComments(readSource(file))
      expect(source).not.toMatch(/passwordHistory/)
    }
  })
})
