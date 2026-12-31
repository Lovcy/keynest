import { promises as fs } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import type {
  BackupInfo,
  BackupRestoreResult,
  BackupStats,
  BackupVaultRelation,
  BackupVerifyResult
} from '@shared/types/backup'
import type { VaultPayload } from '@shared/types/vault'
import { HEADER_MAX_BYTES, VAULT_MAX_BYTES, parseContainerHeader } from './crypto'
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
/** 容器头部的最大占用：前缀（魔数 + 版本 + 头长）加头部 JSON。 */
const HEADER_PROBE_BYTES = 10 + HEADER_MAX_BYTES
/** 逐块比较文件时的块大小。 */
const COMPARE_CHUNK_BYTES = 1024 * 1024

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

/**
 * 只读容器头部取得密码库标识（vaultId）；文件不可读或头部不合法时返回 null。
 * 不解密、不读取密文段。
 */
async function readVaultId(path: string): Promise<string | null> {
  let handle: Awaited<ReturnType<typeof fs.open>> | null = null
  try {
    handle = await fs.open(path, 'r')
    const buffer = Buffer.alloc(HEADER_PROBE_BYTES)
    const { bytesRead } = await handle.read(buffer, 0, HEADER_PROBE_BYTES, 0)
    return parseContainerHeader(buffer.subarray(0, bytesRead)).vaultId
  } catch {
    return null
  } finally {
    if (handle) await handle.close().catch(() => undefined)
  }
}

/** 逐块比较两个文件是否逐字节一致；大小不同直接返回 false，读取失败时抛错由调用方处理。 */
async function filesAreIdentical(leftPath: string, rightPath: string): Promise<boolean> {
  const left = await fs.open(leftPath, 'r')
  let right: Awaited<ReturnType<typeof fs.open>> | null = null
  try {
    right = await fs.open(rightPath, 'r')
    const [leftStat, rightStat] = await Promise.all([left.stat(), right.stat()])
    if (leftStat.size !== rightStat.size) return false

    const leftBuffer = Buffer.alloc(COMPARE_CHUNK_BYTES)
    const rightBuffer = Buffer.alloc(COMPARE_CHUNK_BYTES)
    for (;;) {
      const leftRead = await left.read(leftBuffer, 0, COMPARE_CHUNK_BYTES, null)
      const rightRead = await right.read(rightBuffer, 0, COMPARE_CHUNK_BYTES, null)
      if (leftRead.bytesRead !== rightRead.bytesRead) return false
      if (leftRead.bytesRead === 0) return true
      if (
        !leftBuffer
          .subarray(0, leftRead.bytesRead)
          .equals(rightBuffer.subarray(0, rightRead.bytesRead))
      ) {
        return false
      }
    }
  } finally {
    await left.close().catch(() => undefined)
    if (right) await right.close().catch(() => undefined)
  }
}

/**
 * 免密判定备份与当前密码库的关系：先比容器头部的 vaultId，再比文件字节。
 * 备份是当前 `.vault` 文件的原样副本，而每次保存都会重写头部与密文，
 * 因此「字节一致」等价于「备份之后没有保存过」。全程不解密。
 */
async function resolveRelation(
  backupPath: string,
  vaultPath: string,
  vaultId: string | null
): Promise<BackupVaultRelation> {
  if (vaultId === null) return 'unknown'

  const backupVaultId = await readVaultId(backupPath)
  if (backupVaultId === null) return 'unknown'
  if (backupVaultId !== vaultId) return 'foreign'

  try {
    return (await filesAreIdentical(vaultPath, backupPath)) ? 'identical' : 'changed'
  } catch {
    return 'unknown'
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
  // 备份是原样副本：生成时必然与源文件逐字节一致。
  return { path: targetPath, createdAt: now.toISOString(), size: stat.size, relation: 'identical' }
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

  const vaultId = await readVaultId(vaultPath)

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
      const relation = await resolveRelation(path, vaultPath, vaultId)
      backups.push({ path, createdAt: parsedAt, size: stat.size, relation })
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
