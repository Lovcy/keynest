import { homedir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { VAULT_FILE_EXTENSION } from '@shared/constants'

const grantedPaths = new Set<string>()

function pathKey(path: string): string {
  const normalized = resolve(path)
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized
}

export function normalizeVaultPath(path: string): string {
  return resolve(path)
}

export function grantVaultPath(path: string): string {
  const normalized = normalizeVaultPath(path)
  grantedPaths.add(pathKey(normalized))
  return normalized
}

export function isVaultPathGranted(path: string): boolean {
  return grantedPaths.has(pathKey(path))
}

export function resetVaultPathGrants(): void {
  grantedPaths.clear()
}

export function isVaultFilePath(path: string): boolean {
  return extname(path).toLowerCase() === VAULT_FILE_EXTENSION
}

export function sanitizeVaultFileName(name: string): string {
  const cleaned = name
    // eslint-disable-next-line no-control-regex -- 必须过滤文件名中的控制字符
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .trim()
    .slice(0, 64)
  return cleaned || '我的密码库'
}

export function defaultVaultDirectory(): string {
  return join(homedir(), 'Documents', 'KeyNest')
}

export function suggestVaultPath(name: string): string {
  return join(defaultVaultDirectory(), `${sanitizeVaultFileName(name)}${VAULT_FILE_EXTENSION}`)
}
