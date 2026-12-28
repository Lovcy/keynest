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

const TRASH_PAGE = 'src/renderer/src/routes/TrashPage.tsx'

describe('回收站安全边界', () => {
  it('回收站页面不发起网络请求', () => {
    const source = stripComments(readSource(TRASH_PAGE))
    for (const pattern of [/fetch\(/, /XMLHttpRequest/, /WebSocket/, /axios/, /EventSource/]) {
      expect(source).not.toMatch(pattern)
    }
  })

  it('回收站页面不写日志', () => {
    const source = stripComments(readSource(TRASH_PAGE))
    expect(source).not.toMatch(/logger|logEvent|console\.(log|info|warn|error)/)
  })

  it('回收站页面不持久化到本地存储', () => {
    const source = stripComments(readSource(TRASH_PAGE))
    expect(source).not.toMatch(/localStorage|sessionStorage|indexedDB|writeFile/)
  })

  it('回收站页面不引用密码历史', () => {
    const source = stripComments(readSource(TRASH_PAGE))
    expect(source).not.toMatch(/passwordHistory/)
  })
})
