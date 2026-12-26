import { promises as fs } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import type {
  BackupInfo,
  BackupRestoreResult,
  BackupStats,
  BackupVerifyResult
} from '@shared/types/backup'
import type { VaultPayload } from '@shared/types/vault'
import { VAULT_MAX_BYTES } from './crypto'
import { VaultError } from './errors'
import type { SessionService } from './session'
import { unlockVaultFile, writeFileAtomic } from './vault-file'

export type BackupKind = 'pre-import' | 'pre-migration' | 'pre-rekey' | 'pre-restore'

/** 备份中心保留的备份份数；安全备份（pre-*）仍各保留 3 份。 */
export const VAULT_BACKUP_KEEP = 5

const BACKUP_KEEP = 3
const FALLBACK_MAX_AGE_MS = 24 * 60 * 60 * 1000
const BACKUP_FILE_PREFIX = '.backup-'
const BACKUP_TIMESTAMP_PATTERN = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{3})$/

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

/** 把文件名里的本地时间戳还原为 ISO 字符串；无法解析时返回 null。 */
function parseBackupTimestamp(value: string): string | null {
  const match = BACKUP_TIMESTAMP_PATTERN.exec(value)
  if (!match) return null
  const [, year, month, day, hour, minute, second, millisecond] = match
  const date = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
    Number(millisecond)
  )
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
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

function countStats(payload: VaultPayload): BackupStats {
  return {
    credentials: payload.credentials.length,
    items: payload.credentials.reduce((total, credential) => total + credential.items.length, 0),
    images: Object.keys(payload.images).length
  }
}

/** 备份路径必须是当前密码库的同目录 `<库名>.backup-<时间>.vault`。 */
export function assertBackupPath(vaultPath: string, backupPath: string): void {
  const { directory, base } = backupBasePath(vaultPath)
  if (dirname(backupPath) !== directory) throw new VaultError('E_INVALID_INPUT')

  const fileName = basename(backupPath)
  const prefix = `${base}${BACKUP_FILE_PREFIX}`
  if (!fileName.startsWith(prefix) || !fileName.toLowerCase().endsWith('.vault')) {
    throw new VaultError('E_INVALID_INPUT')
  }
  const stamp = fileName.slice(prefix.length, -'.vault'.length)
  if (!BACKUP_TIMESTAMP_PATTERN.test(stamp)) throw new VaultError('E_INVALID_INPUT')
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

  await pruneBackups(directory, `${base}.${kind}-`, BACKUP_KEEP)
  return targetPath
}

/** 生成一份备份中心备份：原始加密文件副本，保留最近 5 份。 */
export async function createBackup(vaultPath: string, now = new Date()): Promise<BackupInfo> {
  await assertCopyableSource(vaultPath)
  const { directory, base } = backupBasePath(vaultPath)
  const fileName = `${base}${BACKUP_FILE_PREFIX}${timestamp(now)}.vault`
  const targetPath = join(directory, fileName)

  try {
    await fs.copyFile(vaultPath, targetPath)
  } catch {
    throw new VaultError('E_SAVE_FAILED')
  }

  await pruneBackups(directory, `${base}${BACKUP_FILE_PREFIX}`, VAULT_BACKUP_KEEP)
  const stat = await fs.stat(targetPath)
  return { path: targetPath, createdAt: now.toISOString(), size: stat.size }
}

/** 列出当前密码库的备份，按时间倒序；目录不存在时返回空数组。 */
export async function listBackups(vaultPath: string): Promise<BackupInfo[]> {
  const { directory, base } = backupBasePath(vaultPath)
  const prefix = `${base}${BACKUP_FILE_PREFIX}`

  let entries: string[]
  try {
    entries = await fs.readdir(directory)
  } catch {
    return []
  }

  const backups: BackupInfo[] = []
  for (const entry of entries) {
    if (!entry.startsWith(prefix) || !entry.toLowerCase().endsWith('.vault')) continue
    const stamp = entry.slice(prefix.length, -'.vault'.length)
    const parsedAt = parseBackupTimestamp(stamp)
    if (parsedAt === null) continue

    const path = join(directory, entry)
    try {
      const stat = await fs.stat(path)
      if (!stat.isFile() || stat.size <= 0 || stat.size > VAULT_MAX_BYTES) continue
      backups.push({ path, createdAt: parsedAt, size: stat.size })
    } catch {
      continue
    }
  }

  return backups.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
}

/** 验证备份：容器完整性 + 解密 + payload 结构校验；不写盘。 */
export async function verifyBackup(options: {
  vaultPath: string
  backupPath: string
  password: string
}): Promise<BackupVerifyResult> {
  assertBackupPath(options.vaultPath, options.backupPath)

  const unlocked = await unlockVaultFile(options.backupPath, options.password, undefined, {
    migrate: false
  })
  try {
    const stamp = basename(options.backupPath).slice(
      basename(options.backupPath).indexOf(BACKUP_FILE_PREFIX) + BACKUP_FILE_PREFIX.length,
      -'.vault'.length
    )
    return {
      createdAt: parseBackupTimestamp(stamp) ?? new Date(0).toISOString(),
      stats: countStats(unlocked.payload)
    }
  } finally {
    unlocked.dek.fill(0)
  }
}

/**
 * 从备份恢复当前密码库：验证 → pre-restore 安全备份 → 原子替换 → 重新解锁。
 * 重新解锁失败时把 pre-restore 备份写回，保证原库可用。
 */
export async function restoreBackup(options: {
  session: SessionService
  vaultPath: string
  backupPath: string
  password: string
}): Promise<BackupRestoreResult> {
  const verified = await verifyBackup(options)
  const safetyPath = await createSafetyBackup(options.vaultPath, 'pre-restore')

  let backupBytes: Buffer
  try {
    backupBytes = await fs.readFile(options.backupPath)
  } catch {
    throw new VaultError('E_SAVE_FAILED')
  }

  await writeFileAtomic(options.vaultPath, backupBytes)

  let payload: VaultPayload
  try {
    payload = await options.session.reloadAfterRestore(options.password)
  } catch (error) {
    // 回滚：把恢复前的安全备份写回原路径。
    try {
      const safetyBytes = await fs.readFile(safetyPath)
      await writeFileAtomic(options.vaultPath, safetyBytes)
    } catch {
      // 回滚失败时保留 pre-restore 备份文件，由用户手动恢复。
    }
    throw error
  }

  return { ...verified, payload }
}

async function pruneBackups(directory: string, prefix: string, keep: number): Promise<void> {
  let entries: string[]
  try {
    entries = await fs.readdir(directory)
  } catch {
    return
  }

  const backups = entries
    .filter((entry) => entry.startsWith(prefix) && entry.toLowerCase().endsWith('.vault'))
    .sort()
  const excess = backups.slice(0, Math.max(0, backups.length - keep))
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
