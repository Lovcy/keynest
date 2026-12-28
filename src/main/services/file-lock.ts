/**
 * 跨进程 vault 写入锁。
 *
 * 设计（见 openspec/changes/keynest-2-vault-compatibility/design.md D4）：
 * - 锁文件 `<vault>.lock`，用 `wx` 独占创建（原子）。
 * - 内容 `{ pid, createdAt, vaultPath }`；PID 不存在或锁过旧视为过期，可回收。
 * - 同进程内可重入（引用计数），避免保存与改密在同一进程内互相阻塞。
 * - 释放：写入完成、失败或进程退出时删除锁文件。
 */

import { promises as fs } from 'node:fs'
import { resolve } from 'node:path'
import { VaultError } from './errors'

export const VAULT_LOCK_SUFFIX = '.lock'
export const VAULT_LOCK_STALE_MS = 10 * 60_000

export interface VaultLockHandle {
  /** 规范化后的 vault 路径（锁绑定的文件）。 */
  vaultPath: string
  /** 锁文件路径。 */
  lockPath: string
}

interface LockRecord {
  pid: number
  createdAt: number
  vaultPath: string
}

export interface LockFileHandle {
  write(data: string): Promise<void>
  close(): Promise<void>
}

export interface VaultLockFileSystem {
  /** 独占创建；文件已存在时返回 null。 */
  openExclusive(path: string): Promise<LockFileHandle | null>
  /** 读取文本；文件不存在时返回 null。 */
  readText(path: string): Promise<string | null>
  /** 删除文件；不存在时忽略。 */
  remove(path: string): Promise<void>
}

const nodeFileSystem: VaultLockFileSystem = {
  async openExclusive(path) {
    try {
      const handle = await fs.open(path, 'wx', 0o600)
      return {
        write: (data) => handle.writeFile(data, 'utf8'),
        close: () => handle.close()
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') return null
      throw error
    }
  },
  async readText(path) {
    try {
      return await fs.readFile(path, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
  },
  async remove(path) {
    await fs.unlink(path).catch(() => undefined)
  }
}

export interface VaultLockOptions {
  fs?: VaultLockFileSystem
  now?: () => number
  isProcessAlive?: (pid: number) => boolean
  staleMs?: number
}

function defaultIsProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    // EPERM：进程存在但无权限；ESRCH：进程不存在。
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** 锁文件路径；Windows 下路径大小写不敏感，统一小写。 */
export function lockPathFor(vaultPath: string): string {
  const normalized = resolve(vaultPath)
  const key = process.platform === 'win32' ? normalized.toLowerCase() : normalized
  return `${key}${VAULT_LOCK_SUFFIX}`
}

const heldLocks = new Map<string, { handle: VaultLockHandle; count: number }>()

/** 测试辅助：清空进程内重入记录。 */
export function resetVaultLocksForTests(): void {
  heldLocks.clear()
}

function isStaleRecord(
  text: string | null,
  now: number,
  isProcessAlive: (pid: number) => boolean,
  staleMs: number
): boolean {
  if (text === null) return true

  let record: Partial<LockRecord>
  try {
    record = JSON.parse(text) as Partial<LockRecord>
  } catch {
    return true
  }

  if (typeof record.pid === 'number' && record.pid > 0) {
    return !isProcessAlive(record.pid)
  }
  if (typeof record.createdAt === 'number') {
    return now - record.createdAt >= staleMs
  }
  return true
}

/**
 * 获取 vault 的跨进程排他锁。
 * 锁被其他进程持有时抛出 `E_FILE_LOCKED`；同进程重入直接返回既有句柄。
 */
export async function acquireVaultLock(
  vaultPath: string,
  options: VaultLockOptions = {}
): Promise<VaultLockHandle> {
  const lockPath = lockPathFor(vaultPath)

  const held = heldLocks.get(lockPath)
  if (held) {
    held.count += 1
    return held.handle
  }

  const fsImpl = options.fs ?? nodeFileSystem
  const now = options.now ?? Date.now
  const isProcessAlive = options.isProcessAlive ?? defaultIsProcessAlive
  const staleMs = options.staleMs ?? VAULT_LOCK_STALE_MS

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const file = await fsImpl.openExclusive(lockPath)
    if (file) {
      const record: LockRecord = { pid: process.pid, createdAt: now(), vaultPath }
      await file.write(JSON.stringify(record))
      await file.close()
      const handle: VaultLockHandle = { vaultPath, lockPath }
      heldLocks.set(lockPath, { handle, count: 1 })
      return handle
    }

    const stale = isStaleRecord(await fsImpl.readText(lockPath), now(), isProcessAlive, staleMs)
    if (!stale || attempt === 1) break
    await fsImpl.remove(lockPath)
  }

  throw new VaultError('E_FILE_LOCKED')
}

/** 释放锁；同进程重入时按引用计数递减，最后一次删除锁文件。 */
export async function releaseVaultLock(
  handle: VaultLockHandle,
  options: { fs?: VaultLockFileSystem } = {}
): Promise<void> {
  const held = heldLocks.get(handle.lockPath)
  if (!held) return

  held.count -= 1
  if (held.count > 0) return

  heldLocks.delete(handle.lockPath)
  const fsImpl = options.fs ?? nodeFileSystem
  await fsImpl.remove(handle.lockPath)
}
