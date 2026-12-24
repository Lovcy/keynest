import { afterEach, describe, expect, it } from 'vitest'
import {
  VAULT_TARGET_SCHEMA_VERSION,
  migrateAndValidatePayload,
  registerMigration,
  resetMigrationsForTests
} from '../../../shared/migrations'
import type { VaultPayload } from '../../../shared/types/vault'

const VAULT_ID = '11111111-1111-4111-8111-111111111111'

function makePayload(overrides: Partial<VaultPayload> = {}): VaultPayload {
  const now = '2026-12-24T00:00:00.000Z'
  return {
    schemaVersion: 2,
    vault: {
      id: VAULT_ID,
      name: '测试密码库',
      createdAt: now,
      updatedAt: now,
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    categories: [],
    tags: [],
    images: {},
    credentials: [],
    ...overrides
  }
}

afterEach(() => {
  resetMigrationsForTests()
})

describe('payload 版本检测', () => {
  it('目标版本直接通过校验且不迁移', () => {
    const result = migrateAndValidatePayload(makePayload())
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.payload.vault.id).toBe(VAULT_ID)
    expect(result.migration).toEqual({
      performed: false,
      fromVersion: VAULT_TARGET_SCHEMA_VERSION,
      toVersion: VAULT_TARGET_SCHEMA_VERSION
    })
  })

  it('更高版本返回 E_UNSUPPORTED_VERSION', () => {
    const result = migrateAndValidatePayload({ ...makePayload(), schemaVersion: 99 })
    expect(result).toEqual({ ok: false, code: 'E_UNSUPPORTED_VERSION' })
  })

  it('缺少 schemaVersion 返回 E_FILE_CORRUPT', () => {
    expect(migrateAndValidatePayload({ vault: {} })).toEqual({ ok: false, code: 'E_FILE_CORRUPT' })
    expect(migrateAndValidatePayload(null)).toEqual({ ok: false, code: 'E_FILE_CORRUPT' })
    expect(migrateAndValidatePayload('nope')).toEqual({ ok: false, code: 'E_FILE_CORRUPT' })
  })

  it('旧版本缺少迁移路径返回 E_FILE_CORRUPT', () => {
    const result = migrateAndValidatePayload({ ...makePayload(), schemaVersion: 1 })
    expect(result).toEqual({ ok: false, code: 'E_FILE_CORRUPT' })
  })
})

describe('迁移执行', () => {
  it('逐级迁移到目标版本并标记 performed', () => {
    registerMigration(1, (payload) => ({ ...(payload as object), schemaVersion: 2 }))

    const result = migrateAndValidatePayload({ ...makePayload(), schemaVersion: 1 })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.payload.schemaVersion).toBe(2)
    expect(result.migration).toEqual({ performed: true, fromVersion: 1, toVersion: 2 })
  })

  it('迁移幂等：同一输入执行两次结果一致', () => {
    const migrate = (payload: unknown): unknown => ({
      ...(payload as object),
      schemaVersion: 2,
      tags: []
    })
    registerMigration(1, migrate)

    const input = { ...makePayload(), schemaVersion: 1, tags: [] }
    const first = migrate(input)
    const second = migrate(first)
    expect(second).toEqual(first)
  })

  it('迁移不推进版本时拒绝，避免死循环', () => {
    registerMigration(1, (payload) => payload)
    const result = migrateAndValidatePayload({ ...makePayload(), schemaVersion: 1 })
    expect(result).toEqual({ ok: false, code: 'E_FILE_CORRUPT' })
  })

  it('迁移后仍不符合目标 schema 时返回 E_FILE_CORRUPT', () => {
    registerMigration(1, () => ({ schemaVersion: 2, vault: {} }))
    const result = migrateAndValidatePayload({ ...makePayload(), schemaVersion: 1 })
    expect(result).toEqual({ ok: false, code: 'E_FILE_CORRUPT' })
  })
})
