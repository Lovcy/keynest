/**
 * payload schemaVersion 的逐版本迁移框架。
 *
 * 设计约束（见 openspec/changes/keynest-2-vault-compatibility/design.md）：
 * - 纯函数，不依赖 Node/Electron。
 * - 迁移在内存中完成，不得把明文写入磁盘。
 * - 每个迁移必须幂等：同一输入重复执行产生相同结果。
 * - 目标版本仍用 `vaultPayloadSchema` 严格校验；只有旧版本走迁移分支。
 */

import type { ErrorCode } from '../error-codes'
import { vaultPayloadSchema } from '../schemas/vault'
import type { VaultPayload } from '../types/vault'
import { BUILTIN_MIGRATIONS } from './builtin'

/** 当前实现支持的目标 payload 版本。 */
export const VAULT_TARGET_SCHEMA_VERSION = 5

export interface MigrationMeta {
  /** 是否实际执行了迁移。 */
  performed: boolean
  /** 迁移前的 payload 版本。 */
  fromVersion: number
  /** 迁移后的 payload 版本（当前目标版本）。 */
  toVersion: number
}

export type MigrationResult =
  { ok: true; payload: VaultPayload; migration: MigrationMeta } | { ok: false; code: ErrorCode }

/**
 * 版本迁移函数：把版本 N 的 payload 变换为版本 N+1 的 payload。
 * 入参与返回值均为 `unknown`：框架不假定旧版本的类型，迁移函数须自行校验输入。
 */
export type MigrationFunction = (payload: unknown) => unknown

const migrations = new Map<number, MigrationFunction>()

/** 注册从 `fromVersion` 升级到下一版本的迁移函数。 */
export function registerMigration(fromVersion: number, migrate: MigrationFunction): void {
  migrations.set(fromVersion, migrate)
}

/** 测试辅助：清空注册表并重新登记内置迁移，避免用例间相互污染。 */
export function resetMigrationsForTests(): void {
  migrations.clear()
  registerBuiltinMigrations()
}

function registerBuiltinMigrations(): void {
  for (const [fromVersion, migrate] of BUILTIN_MIGRATIONS) {
    registerMigration(fromVersion, migrate)
  }
}

registerBuiltinMigrations()

function readSchemaVersion(raw: unknown): number | null {
  if (typeof raw !== 'object' || raw === null) return null
  const version = (raw as { schemaVersion?: unknown }).schemaVersion
  return typeof version === 'number' && Number.isInteger(version) ? version : null
}

/**
 * 检测 payload 版本，按需逐级迁移，并用目标版本 schema 严格校验。
 *
 * - 版本等于目标版本：直接校验，不迁移。
 * - 版本低于目标版本：按注册迁移逐级升级后再校验；缺迁移路径返回 `E_FILE_CORRUPT`。
 * - 版本高于目标版本：返回 `E_UNSUPPORTED_VERSION`，不写回任何数据。
 */
export function migrateAndValidatePayload(raw: unknown): MigrationResult {
  const version = readSchemaVersion(raw)
  if (version === null) return { ok: false, code: 'E_FILE_CORRUPT' }
  if (version > VAULT_TARGET_SCHEMA_VERSION) {
    return { ok: false, code: 'E_UNSUPPORTED_VERSION' }
  }

  const fromVersion = version
  let current: unknown = raw

  while (readSchemaVersion(current) !== VAULT_TARGET_SCHEMA_VERSION) {
    const currentVersion = readSchemaVersion(current)
    if (currentVersion === null || currentVersion > VAULT_TARGET_SCHEMA_VERSION) {
      return { ok: false, code: 'E_FILE_CORRUPT' }
    }
    const migrate = migrations.get(currentVersion)
    if (!migrate) return { ok: false, code: 'E_FILE_CORRUPT' }

    current = migrate(current)

    const nextVersion = readSchemaVersion(current)
    // 迁移必须推进版本，否则会死循环。
    if (nextVersion === null || nextVersion <= currentVersion) {
      return { ok: false, code: 'E_FILE_CORRUPT' }
    }
  }

  const parsed = vaultPayloadSchema.safeParse(current)
  if (!parsed.success) return { ok: false, code: 'E_FILE_CORRUPT' }

  return {
    ok: true,
    payload: parsed.data as VaultPayload,
    migration: {
      performed: fromVersion !== VAULT_TARGET_SCHEMA_VERSION,
      fromVersion,
      toVersion: VAULT_TARGET_SCHEMA_VERSION
    }
  }
}
