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

const BACKUPS_SERVICE = 'src/main/services/backups.ts'
const BACKUP_PAGE = 'src/renderer/src/routes/BackupPage.tsx'

describe('备份中心安全边界', () => {
  it('备份服务不发起网络请求', () => {
    const source = stripComments(readSource(BACKUPS_SERVICE))
    for (const pattern of [
      /fetch\(/,
      /XMLHttpRequest/,
      /WebSocket/,
      /axios/,
      /EventSource/,
      /\bnet\./
    ]) {
      expect(source).not.toMatch(pattern)
    }
  })

  it('备份服务不写日志', () => {
    const source = stripComments(readSource(BACKUPS_SERVICE))
    expect(source).not.toMatch(/logger|logEvent|console\.(log|info|warn|error)/)
  })

  it('备份服务不持久化到本地存储', () => {
    const source = stripComments(readSource(BACKUPS_SERVICE))
    expect(source).not.toMatch(/localStorage|sessionStorage|indexedDB/)
  })

  it('备份服务不把备份路径或密码写进日志', () => {
    const source = stripComments(readSource(BACKUPS_SERVICE))
    expect(source).not.toMatch(/console\.(log|info|warn|error)/)
    expect(source).not.toMatch(/\bpassword\b.*console|console.*\bpassword\b/)
  })

  it('备份页面不发起网络请求', () => {
    const source = stripComments(readSource(BACKUP_PAGE))
    for (const pattern of [/fetch\(/, /XMLHttpRequest/, /WebSocket/, /axios/, /EventSource/]) {
      expect(source).not.toMatch(pattern)
    }
  })

  it('备份页面不写日志也不持久化到本地存储', () => {
    const source = stripComments(readSource(BACKUP_PAGE))
    expect(source).not.toMatch(/logger|logEvent|console\.(log|info|warn|error)/)
    expect(source).not.toMatch(/localStorage|sessionStorage|indexedDB/)
  })

  it('备份页面只通过 preload 窄接口访问备份', () => {
    const source = stripComments(readSource(BACKUP_PAGE))
    expect(source).toMatch(/window\.workbench\.backup\.(list|create|verify|restore)/)
    expect(source).not.toMatch(/ipcRenderer|require\(|process\./)
  })
})
