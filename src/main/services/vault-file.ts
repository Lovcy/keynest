import { randomBytes, randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { DEFAULT_CATEGORY_NAMES } from '@shared/constants'
import { VAULT_TARGET_SCHEMA_VERSION, type MigrationMeta } from '@shared/migrations'
import type { VaultPayload } from '@shared/types/vault'
import {
  VAULT_MAX_BYTES,
  createVaultContainer,
  parseContainer,
  sealPayload,
  unlockVaultContainer,
  type KdfOptions,
  type VaultHeader
} from './crypto'
import { VaultError } from './errors'
import { acquireVaultLock, releaseVaultLock } from './file-lock'
import { assertPayloadIntegrity } from './payload-integrity'
import { createSafetyBackup } from './backups'

export interface VaultFileSnapshot {
  path: string
  mtimeMs: number
  size: number
}

export interface DiscoveredVault {
  header: VaultHeader
  snapshot: VaultFileSnapshot
}

export interface UnlockedVault {
  payload: VaultPayload
  dek: Buffer
  header: VaultHeader
  snapshot: VaultFileSnapshot
  migration: MigrationMeta
}

export interface CreateVaultFileOptions {
  path: string
  name: string
  password: string
  autoLockMinutes: 0 | 5 | 15 | 30
  appVersion: string
  kdf?: Partial<KdfOptions>
}

interface ReadVaultFile {
  bytes: Buffer
  snapshot: VaultFileSnapshot
}

function corrupt(): VaultError {
  return new VaultError('E_FILE_CORRUPT')
}

function snapshotOf(path: string, stat: { mtimeMs: number; size: number }): VaultFileSnapshot {
  return { path, mtimeMs: stat.mtimeMs, size: stat.size }
}

async function readVaultFile(path: string): Promise<ReadVaultFile> {
  let stat
  try {
    stat = await fs.stat(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new VaultError('E_FILE_NOT_FOUND')
    }
    throw new VaultError('E_FILE_CORRUPT')
  }

  if (!stat.isFile() || stat.size <= 0 || stat.size > VAULT_MAX_BYTES) throw corrupt()

  let bytes: Buffer
  try {
    bytes = await fs.readFile(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new VaultError('E_FILE_NOT_FOUND')
    }
    throw corrupt()
  }

  if (bytes.length > VAULT_MAX_BYTES) throw corrupt()

  const after = await fs.stat(path)
  if (after.mtimeMs !== stat.mtimeMs || after.size !== stat.size) {
    throw new VaultError('E_FILE_MODIFIED')
  }

  return { bytes, snapshot: snapshotOf(path, after) }
}

export function createEmptyPayload(
  vaultId: string,
  name: string,
  autoLockMinutes: 0 | 5 | 15 | 30
): VaultPayload {
  const now = new Date().toISOString()
  return {
    schemaVersion: VAULT_TARGET_SCHEMA_VERSION,
    vault: {
      id: vaultId,
      name,
      createdAt: now,
      updatedAt: now,
      revision: 1,
      lastExportedAt: null,
      settings: {
        autoLockMinutes,
        clipboardClearSeconds: 30
      }
    },
    categories: DEFAULT_CATEGORY_NAMES.map((categoryName, index) => ({
      id: randomUUID(),
      name: categoryName,
      builtin: true,
      order: index
    })),
    tags: [],
    images: {},
    credentials: [],
    trash: []
  }
}

export async function openVaultHeader(path: string): Promise<DiscoveredVault> {
  const { bytes, snapshot } = await readVaultFile(path)
  const { header } = parseContainer(bytes)
  return { header, snapshot }
}

export async function createVaultFile(options: CreateVaultFileOptions): Promise<UnlockedVault> {
  const vaultId = randomUUID()
  const payload = createEmptyPayload(vaultId, options.name, options.autoLockMinutes)
  const created = await createVaultContainer({
    payload,
    password: options.password,
    appVersion: options.appVersion,
    vaultId,
    kdf: options.kdf
  })

  try {
    await writeFileAtomic(options.path, created.bytes)
  } catch (error) {
    created.dek.fill(0)
    throw error
  }

  const stat = await fs.stat(options.path)
  return {
    payload,
    dek: created.dek,
    header: created.header,
    snapshot: snapshotOf(options.path, stat),
    migration: {
      performed: false,
      fromVersion: VAULT_TARGET_SCHEMA_VERSION,
      toVersion: VAULT_TARGET_SCHEMA_VERSION
    }
  }
}

export interface UnlockVaultFileOptions {
  /**
   * 检测到旧版本 payload 时是否自动迁移并写回。
   * 仅会话解锁路径需要；改密验证、导出与导入解密不应修改文件。
   */
  migrate?: boolean
}

export async function unlockVaultFile(
  path: string,
  password: string,
  expected?: DiscoveredVault,
  options: UnlockVaultFileOptions = {}
): Promise<UnlockedVault> {
  const shouldMigrate = options.migrate !== false
  const { bytes, snapshot } = await readVaultFile(path)
  const unlocked = await unlockVaultContainer(bytes, password)

  if (expected && expected.header.vaultId !== unlocked.header.vaultId) {
    unlocked.dek.fill(0)
    throw corrupt()
  }

  if (!shouldMigrate || !unlocked.migration.performed) {
    return {
      payload: unlocked.payload,
      dek: unlocked.dek,
      header: unlocked.header,
      snapshot,
      migration: unlocked.migration
    }
  }

  // 迁移：先创建加密备份，再用当前 DEK 与 header 重新封装并原子写回。
  await createSafetyBackup(path, 'pre-migration')

  let sealed: { bytes: Buffer; header: VaultHeader }
  try {
    sealed = sealPayload(unlocked.payload, unlocked.dek, unlocked.header)
  } catch (error) {
    unlocked.dek.fill(0)
    if (error instanceof VaultError) throw error
    throw new VaultError('E_SAVE_FAILED')
  }

  try {
    await writeFileAtomic(path, sealed.bytes)
  } catch (error) {
    if (error instanceof VaultError) throw error
    throw new VaultError('E_SAVE_FAILED')
  }

  const nextStat = await fs.stat(path)
  return {
    payload: unlocked.payload,
    dek: unlocked.dek,
    header: sealed.header,
    snapshot: snapshotOf(path, nextStat),
    migration: unlocked.migration
  }
}

export async function saveVaultFile(input: {
  path: string
  payload: VaultPayload
  dek: Buffer
  header: VaultHeader
  snapshot: VaultFileSnapshot
}): Promise<{ header: VaultHeader; snapshot: VaultFileSnapshot }> {
  let stat
  try {
    stat = await fs.stat(input.path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new VaultError('E_FILE_NOT_FOUND')
    }
    throw new VaultError('E_SAVE_FAILED')
  }

  if (stat.mtimeMs !== input.snapshot.mtimeMs || stat.size !== input.snapshot.size) {
    throw new VaultError('E_FILE_MODIFIED')
  }

  if (input.payload.vault.id !== input.header.vaultId) {
    throw new VaultError('E_INVALID_PAYLOAD')
  }
  assertPayloadIntegrity(input.payload)

  const sealed = sealPayload(input.payload, input.dek, input.header)
  await writeFileAtomic(input.path, sealed.bytes)

  const nextStat = await fs.stat(input.path)
  return { header: sealed.header, snapshot: snapshotOf(input.path, nextStat) }
}

export async function rekeyVaultFile(input: {
  path: string
  payload: VaultPayload
  dek: Buffer
  header: VaultHeader
  snapshot: VaultFileSnapshot
  newPassword: string
  appVersion: string
  kdf?: Partial<KdfOptions>
}): Promise<{ header: VaultHeader; snapshot: VaultFileSnapshot }> {
  let stat
  try {
    stat = await fs.stat(input.path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new VaultError('E_FILE_NOT_FOUND')
    }
    throw new VaultError('E_SAVE_FAILED')
  }

  if (stat.mtimeMs !== input.snapshot.mtimeMs || stat.size !== input.snapshot.size) {
    throw new VaultError('E_FILE_MODIFIED')
  }

  if (input.payload.vault.id !== input.header.vaultId) {
    throw new VaultError('E_INVALID_PAYLOAD')
  }
  assertPayloadIntegrity(input.payload)

  const created = await createVaultContainer({
    payload: input.payload,
    password: input.newPassword,
    vaultId: input.header.vaultId,
    dek: input.dek,
    appVersion: input.appVersion,
    kdf: input.kdf
  })

  try {
    await writeFileAtomic(input.path, created.bytes)
  } catch (error) {
    if (error instanceof VaultError) throw error
    throw new VaultError('E_SAVE_FAILED')
  }

  const nextStat = await fs.stat(input.path)
  return { header: created.header, snapshot: snapshotOf(input.path, nextStat) }
}

export async function writeFileAtomic(targetPath: string, bytes: Buffer): Promise<void> {
  if (bytes.length === 0 || bytes.length > VAULT_MAX_BYTES) {
    throw new VaultError('E_SAVE_FAILED')
  }

  // 跨进程排他锁：同一 `.vault` 的写入互斥；同进程重入由 file-lock 处理。
  let lock: Awaited<ReturnType<typeof acquireVaultLock>>
  try {
    lock = await acquireVaultLock(targetPath)
  } catch (error) {
    if (error instanceof VaultError) throw error
    throw new VaultError('E_SAVE_FAILED')
  }

  const directory = dirname(targetPath)
  const tempPath = join(
    directory,
    `.${basename(targetPath)}.tmp-${process.pid}-${randomBytes(8).toString('hex')}`
  )

  let handle: Awaited<ReturnType<typeof fs.open>> | null = null
  try {
    handle = await fs.open(tempPath, 'wx', 0o600)
    await handle.writeFile(bytes)
    await handle.sync()
    await handle.close()
    handle = null
    await fs.rename(tempPath, targetPath)
  } catch {
    if (handle) {
      await handle.close().catch(() => undefined)
    }
    await fs.rm(tempPath, { force: true }).catch(() => undefined)
    throw new VaultError('E_SAVE_FAILED')
  } finally {
    await releaseVaultLock(lock)
  }
}
