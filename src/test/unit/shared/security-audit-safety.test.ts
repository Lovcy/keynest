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

const AUDIT_SOURCE = 'src/shared/security-audit.ts'
const PAGE_SOURCE = 'src/renderer/src/routes/SecurityAuditPage.tsx'

describe('安全检测边界', () => {
  it('检测不发起网络请求', () => {
    const source = stripComments(readSource(AUDIT_SOURCE))
    for (const pattern of [/fetch\(/, /XMLHttpRequest/, /WebSocket/, /axios/, /EventSource/]) {
      expect(source).not.toMatch(pattern)
    }
  })

  it('检测不写日志', () => {
    const source = stripComments(readSource(AUDIT_SOURCE))
    expect(source).not.toMatch(/logger|logEvent|console\.(log|info|warn|error)/)
  })

  it('检测与页面都不计算评分或风险等级', () => {
    for (const file of [AUDIT_SOURCE, PAGE_SOURCE]) {
      const source = stripComments(readSource(file))
      expect(source).not.toMatch(/score|rating|grade|riskLevel|安全分|评分/gi)
    }
  })

  it('检测不持久化结果', () => {
    const source = stripComments(readSource(AUDIT_SOURCE))
    expect(source).not.toMatch(/localStorage|sessionStorage|indexedDB|writeFile/)
  })
})
