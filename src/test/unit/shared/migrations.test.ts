import { afterEach, describe, expect, it } from 'vitest'
import {
  VAULT_TARGET_SCHEMA_VERSION,
  migrateAndValidatePayload,
  registerMigration,
  resetMigrationsForTests
} from '../../../shared/migrations'
import { migrateV2ToV3 } from '../../../shared/migrations/v2-to-v3'
import { migrateV3ToV4 } from '../../../shared/migrations/v3-to-v4'
import { migrateV4ToV5 } from '../../../shared/migrations/v4-to-v5'
import type { VaultPayload } from '../../../shared/types/vault'

const VAULT_ID = '11111111-1111-4111-8111-111111111111'

function makePayload(overrides: Partial<VaultPayload> = {}): VaultPayload {
  const now = '2026-12-24T00:00:00.000Z'
  return {
    schemaVersion: 5,
    vault: {
      id: VAULT_ID,
      name: '测试密码库',
      createdAt: now,
      updatedAt: now,
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    tags: [],
    images: {},
    credentials: [],
    trash: [],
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
    expect(result.payload.schemaVersion).toBe(VAULT_TARGET_SCHEMA_VERSION)
    expect(result.migration).toEqual({
      performed: true,
      fromVersion: 1,
      toVersion: VAULT_TARGET_SCHEMA_VERSION
    })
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

describe('v2 → v3 迁移', () => {
  type MigratedPayload = {
    schemaVersion: number
    credentials: Array<{ items: Array<Record<string, unknown>> }>
  }

  const v2Item = {
    id: '22222222-2222-4222-8222-222222222222',
    name: '主号',
    username: 'user@example.test',
    password: 'secret',
    notes: '',
    isDefault: true,
    createdAt: '2026-12-24T00:00:00.000Z',
    updatedAt: '2026-12-24T00:00:00.000Z'
  }

  const v2Payload = {
    ...makePayload(),
    schemaVersion: 2,
    credentials: [
      {
        id: '33333333-3333-4333-8333-333333333333',
        name: '示例凭据',
        type: 'website',
        url: 'https://example.test',
        typeFields: {},
        imageId: null,
        tagIds: [],
        notes: '',
        favorite: false,
        pinned: false,
        items: [v2Item],
        createdAt: '2026-12-24T00:00:00.000Z',
        updatedAt: '2026-12-24T00:00:00.000Z',
        lastUsedAt: null
      }
    ]
  }

  it('为缺少 passwordHistory 的账号项补空数组', () => {
    const migrated = migrateV2ToV3(v2Payload) as MigratedPayload
    expect(migrated.schemaVersion).toBe(3)
    expect(migrated.credentials[0]?.items[0]?.passwordHistory).toEqual([])
  })

  it('已有 passwordHistory 的账号项原样保留', () => {
    const entry = {
      id: '44444444-4444-4444-8444-444444444444',
      value: 'old-secret',
      changedAt: '2026-12-24T00:00:00.000Z'
    }
    const input = {
      ...v2Payload,
      credentials: [
        {
          ...v2Payload.credentials[0],
          items: [{ ...v2Item, passwordHistory: [entry] }]
        }
      ]
    }
    const migrated = migrateV2ToV3(input) as MigratedPayload
    expect(migrated.credentials[0]?.items[0]?.passwordHistory).toEqual([entry])
  })

  it('迁移幂等：同一输入执行两次结果一致', () => {
    const first = migrateV2ToV3(v2Payload)
    const second = migrateV2ToV3(first)
    expect(second).toEqual(first)
  })

  it('缺少 credentials 时原样返回', () => {
    const input = { schemaVersion: 2, vault: {} }
    expect(migrateV2ToV3(input)).toEqual(input)
  })

  it('迁移后通过目标版本 schema 并标记 performed', () => {
    const result = migrateAndValidatePayload(v2Payload)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.payload.schemaVersion).toBe(VAULT_TARGET_SCHEMA_VERSION)
    expect(result.payload.credentials[0]?.items[0]?.passwordHistory).toEqual([])
    expect(result.payload.trash).toEqual([])
    expect(result.migration).toEqual({
      performed: true,
      fromVersion: 2,
      toVersion: VAULT_TARGET_SCHEMA_VERSION
    })
  })
})

describe('v3 → v4 迁移', () => {
  type MigratedPayload = {
    schemaVersion: number
    trash: unknown
  }

  const v3Payload = {
    ...makePayload(),
    schemaVersion: 3
  }

  it('为缺少 trash 的 payload 补空数组', () => {
    const withoutTrash: Record<string, unknown> = { ...v3Payload }
    delete withoutTrash.trash
    const migrated = migrateV3ToV4(withoutTrash) as MigratedPayload
    expect(migrated.schemaVersion).toBe(4)
    expect(migrated.trash).toEqual([])
  })

  it('已有 trash 数组原样保留', () => {
    const entry = {
      id: '55555555-5555-4555-8555-555555555555',
      credential: {
        id: '66666666-6666-4666-8666-666666666666',
        name: '已删除凭据',
        type: 'website',
        url: '',
        typeFields: {},
        imageId: null,
        tagIds: [],
        notes: '',
        favorite: false,
        pinned: false,
        items: [],
        createdAt: '2026-12-24T00:00:00.000Z',
        updatedAt: '2026-12-24T00:00:00.000Z',
        lastUsedAt: null
      },
      deletedAt: '2026-12-24T00:00:00.000Z'
    }
    const migrated = migrateV3ToV4({ ...v3Payload, trash: [entry] }) as MigratedPayload
    expect(migrated.trash).toEqual([entry])
  })

  it('迁移幂等：同一输入执行两次结果一致', () => {
    const first = migrateV3ToV4(v3Payload)
    const second = migrateV3ToV4(first)
    expect(second).toEqual(first)
  })

  it('非对象输入原样返回', () => {
    expect(migrateV3ToV4(null)).toBeNull()
    expect(migrateV3ToV4('nope')).toBe('nope')
  })

  it('迁移后通过目标版本 schema 并标记 performed', () => {
    const withoutTrash: Record<string, unknown> = { ...v3Payload }
    delete withoutTrash.trash
    const result = migrateAndValidatePayload(withoutTrash)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.payload.schemaVersion).toBe(VAULT_TARGET_SCHEMA_VERSION)
    expect(result.payload.trash).toEqual([])
    expect(result.migration).toEqual({
      performed: true,
      fromVersion: 3,
      toVersion: VAULT_TARGET_SCHEMA_VERSION
    })
  })
})

describe('v4 → v5 迁移', () => {
  type MigratedPayload = {
    schemaVersion: number
    categories?: unknown
    credentials: Array<Record<string, unknown>>
    trash: Array<{ credential: Record<string, unknown> }>
  }

  const v4Payload = {
    ...makePayload(),
    schemaVersion: 4,
    categories: [{ id: 'cat-1', name: '办公', builtin: true, order: 0 }],
    credentials: [
      {
        id: '33333333-3333-4333-8333-333333333333',
        name: '示例凭据',
        type: 'website',
        url: '',
        typeFields: {},
        imageId: null,
        categoryId: 'cat-1',
        tagIds: [],
        notes: '',
        favorite: false,
        pinned: false,
        items: [],
        createdAt: '2026-12-24T00:00:00.000Z',
        updatedAt: '2026-12-24T00:00:00.000Z',
        lastUsedAt: null
      }
    ],
    trash: [
      {
        id: '55555555-5555-4555-8555-555555555555',
        credential: {
          id: '44444444-4444-4444-8444-444444444444',
          name: '已删除',
          type: 'website',
          url: '',
          typeFields: {},
          imageId: null,
          categoryId: 'cat-1',
          tagIds: [],
          notes: '',
          favorite: false,
          pinned: false,
          items: [],
          createdAt: '2026-12-24T00:00:00.000Z',
          updatedAt: '2026-12-24T00:00:00.000Z',
          lastUsedAt: null
        },
        deletedAt: '2026-12-24T00:00:00.000Z'
      }
    ]
  }

  it('丢弃 categories 与凭据上的 categoryId', () => {
    const migrated = migrateV4ToV5(v4Payload) as MigratedPayload
    expect(migrated.schemaVersion).toBe(5)
    expect(migrated.categories).toBeUndefined()
    expect(migrated.credentials[0]).not.toHaveProperty('categoryId')
    expect(migrated.trash[0]?.credential).not.toHaveProperty('categoryId')
  })

  it('迁移幂等：同一输入执行两次结果一致', () => {
    const first = migrateV4ToV5(v4Payload)
    const second = migrateV4ToV5(first)
    expect(second).toEqual(first)
  })

  it('非对象输入原样返回', () => {
    expect(migrateV4ToV5(null)).toBeNull()
    expect(migrateV4ToV5('nope')).toBe('nope')
  })

  it('迁移后通过目标版本 schema 并标记 performed', () => {
    const result = migrateAndValidatePayload(v4Payload)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.payload.schemaVersion).toBe(VAULT_TARGET_SCHEMA_VERSION)
    expect(result.payload.credentials[0]).not.toHaveProperty('categoryId')
    expect(result.migration).toEqual({
      performed: true,
      fromVersion: 4,
      toVersion: VAULT_TARGET_SCHEMA_VERSION
    })
  })
})
