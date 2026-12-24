import { promises as fs } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { VAULT_MAX_BYTES } from './crypto'
import { VaultError } from './errors'

export type BackupKind = 'pre-import' | 'pre-migration' | 'pre-rekey'

const BACKUP_KEEP = 3
const FALLBACK_MAX_AGE_MS = 24 * 60 * 60 * 1000

function timestamp(date: Date): string {
  const pad = (value: number, length = 2): string => String(value).padStart(length, '0')
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
    pad(date.getMilliseconds(), 3)
  ].join('')
}

function backupBasePath(vaultPath: string): { directory: string; base: string } {
  const directory = dirname(vaultPath)
  const extension = extname(vaultPath)
  const fileName = basename(vaultPath)
  const base =
    extension.toLowerCase() === '.vault' ? fileName.slice(0, -extension.length) : fileName
  return { directory, base }
}

async function assertCopyableSource(path: string): Promise<void> {
  let stat
  try {
    stat = await fs.stat(path)
  } catch {
    throw new VaultError('E_SAVE_FAILED')
  }
  if (!stat.isFile() || stat.size <= 0 || stat.size > VAULT_MAX_BYTES) {
    throw new VaultError('E_SAVE_FAILED')
  }
}

export async function createSafetyBackup(
  vaultPath: string,
  kind: BackupKind,
  now = new Date()
): Promise<string> {
  await assertCopyableSource(vaultPath)
  const { directory, base } = backupBasePath(vaultPath)
  const fileName = `${base}.${kind}-${timestamp(now)}.vault`
  const targetPath = join(directory, fileName)

  try {
    await fs.copyFile(vaultPath, targetPath)
  } catch {
    throw new VaultError('E_SAVE_FAILED')
  }

  await pruneBackups(directory, `${base}.${kind}-`)
  return targetPath
}

async function pruneBackups(directory: string, prefix: string): Promise<void> {
  let entries: string[]
  try {
    entries = await fs.readdir(directory)
  } catch {
    return
  }

  const backups = entries
    .filter((entry) => entry.startsWith(prefix) && entry.toLowerCase().endsWith('.vault'))
    .sort()
  const excess = backups.slice(0, Math.max(0, backups.length - BACKUP_KEEP))
  for (const entry of excess) {
    await fs.unlink(join(directory, entry)).catch(() => undefined)
  }
}

export async function refreshFallbackBackup(
  vaultPath: string,
  now = Date.now()
): Promise<string | null> {
  const backupPath = `${vaultPath}.bak`
  try {
    const stat = await fs.stat(backupPath)
    if (now - stat.mtimeMs < FALLBACK_MAX_AGE_MS) return null
  } catch {
    // 缺失时创建
  }

  await assertCopyableSource(vaultPath)
  try {
    await fs.copyFile(vaultPath, backupPath)
  } catch {
    throw new VaultError('E_SAVE_FAILED')
  }
  return backupPath
}
