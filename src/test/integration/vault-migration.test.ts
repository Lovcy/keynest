import { createCipheriv } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { canonicalStringify } from '@shared/canonical-json'
import { registerMigration, resetMigrationsForTests } from '@shared/migrations'
import {
  CONTAINER_VERSION,
  NONCE_BYTES,
  VAULT_MAGIC,
  type VaultHeader
} from '../../main/services/crypto'
import { VaultError } from '../../main/services/errors'
import { createVaultFile, unlockVaultFile } from '../../main/services/vault-file'
import type { createSafetyBackup } from '../../main/services/backups'

type BackupsModule = { createSafetyBackup: typeof createSafetyBackup }

const backupsControl = vi.hoisted(() => ({
  override: null as BackupsModule['createSafetyBackup'] | null
}))

vi.mock('../../main/services/backups', async () => {
  const actual = (await vi.importActual<BackupsModule>(
    '../../main/services/backups'
  )) as BackupsModule
  return {
    ...actual,
    createSafetyBackup: (...args: Parameters<BackupsModule['createSafetyBackup']>) =>
      (backupsControl.override ?? actual.createSafetyBackup)(...args)
  }
})

const FAST_KDF = { n: 16384, r: 8, p: 1 }
const PASSWORD = 'migration test password'
const NAME = '迁移测试库'

let directory: string
let vaultPath: string

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'keynest-migration-'))
  vaultPath = join(directory, 'test.vault')
})

afterEach(async () => {
  backupsControl.override = null
  resetMigrationsForTests()
  await fs.rm(directory, { recursive: true, force: true })
})

/** 测试专用：绕过 `sealPayload` 的 schema 校验，封装任意版本的 payload。 */
function sealRawPayload(payload: unknown, dek: Buffer, header: VaultHeader): Buffer {
  const nonce = Buffer.alloc(NONCE_BYTES, 9)
  const nextHeader: VaultHeader = {
    ...header,
    payload: { nonce: nonce.toString('base64'), compression: 'gzip' }
  }
  const headerRaw = Buffer.from(canonicalStringify(nextHeader), 'utf8')
  const plaintext = gzipSync(Buffer.from(canonicalStringify(payload), 'utf8'), { level: 6 })

  const cipher = createCipheriv('aes-256-gcm', dek, nonce)
  cipher.setAAD(Buffer.concat([VAULT_MAGIC, Buffer.from([0, CONTAINER_VERSION]), headerRaw]))
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()])

  const bytes = Buffer.alloc(10 + headerRaw.length + ciphertext.length)
  VAULT_MAGIC.copy(bytes, 0)
  bytes.writeUInt16BE(CONTAINER_VERSION, 4)
  bytes.writeUInt32BE(headerRaw.length, 6)
  headerRaw.copy(bytes, 10)
  ciphertext.copy(bytes, 10 + headerRaw.length)
  return bytes
}

/** 生成一个 payload schemaVersion=1 的旧版本密码库。 */
async function createLegacyVault(): Promise<void> {
  const created = await createVaultFile({
    path: vaultPath,
    name: NAME,
    password: PASSWORD,
    autoLockMinutes: 15,
    appVersion: '0.1.0',
    kdf: FAST_KDF
  })
  const legacy = { ...created.payload, schemaVersion: 1 }
  await fs.writeFile(vaultPath, sealRawPayload(legacy, created.dek, created.header))
  created.dek.fill(0)
}

describe('旧版本密码库迁移', () => {
  it('解锁时备份、迁移并写回；再次解锁不重复迁移', async () => {
    await createLegacyVault()
    registerMigration(1, (input) => ({ ...(input as object), schemaVersion: 2 }))

    const first = await unlockVaultFile(vaultPath, PASSWORD)
    expect(first.migration).toEqual({ performed: true, fromVersion: 1, toVersion: 4 })
    expect(first.payload.schemaVersion).toBe(4)
    expect(first.payload.vault.name).toBe(NAME)
    first.dek.fill(0)

    // 迁移前备份已创建且可解锁。
    const entries = await fs.readdir(directory)
    const backupName = entries.find((entry) => entry.includes('pre-migration'))
    expect(backupName).toBeDefined()
    const backup = await unlockVaultFile(
      join(directory, backupName as string),
      PASSWORD,
      undefined,
      { migrate: false }
    )
    expect(backup.payload.vault.name).toBe(NAME)
    backup.dek.fill(0)

    // 写回后文件已是目标版本，再次解锁不再迁移。
    const second = await unlockVaultFile(vaultPath, PASSWORD)
    expect(second.migration.performed).toBe(false)
    expect(second.payload.schemaVersion).toBe(4)
    second.dek.fill(0)
  })

  it('迁移前备份失败时中止迁移且原文件不变', async () => {
    await createLegacyVault()
    registerMigration(1, (input) => ({ ...(input as object), schemaVersion: 2 }))
    backupsControl.override = async () => {
      throw new VaultError('E_SAVE_FAILED')
    }

    const before = await fs.readFile(vaultPath)
    await expect(unlockVaultFile(vaultPath, PASSWORD)).rejects.toMatchObject({
      code: 'E_SAVE_FAILED'
    })
    expect((await fs.readFile(vaultPath)).equals(before)).toBe(true)
  })

  it('migrate:false 时只读解锁，不写回文件', async () => {
    await createLegacyVault()
    registerMigration(1, (input) => ({ ...(input as object), schemaVersion: 2 }))

    const before = await fs.readFile(vaultPath)
    const unlocked = await unlockVaultFile(vaultPath, PASSWORD, undefined, { migrate: false })
    expect(unlocked.migration.performed).toBe(true)
    expect((await fs.readFile(vaultPath)).equals(before)).toBe(true)
    unlocked.dek.fill(0)

    const entries = await fs.readdir(directory)
    expect(entries.some((entry) => entry.includes('pre-migration'))).toBe(false)
  })
})
