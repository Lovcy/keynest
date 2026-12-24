import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  createVaultInputSchema,
  saveVaultInputSchema,
  unlockInputSchema,
  vaultPayloadSchema
} from '@shared/schemas/vault'

function validPayload() {
  return {
    schemaVersion: 4,
    vault: {
      id: randomUUID(),
      name: '测试密码库',
      createdAt: '2026-12-17T00:00:00.000Z',
      updatedAt: '2026-12-17T00:00:00.000Z',
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    categories: [],
    tags: [],
    images: {},
    credentials: [],
    trash: []
  }
}

describe('创建密码库入参校验', () => {
  it('接受合法输入并去除名称首尾空白', () => {
    const parsed = createVaultInputSchema.parse({
      path: 'C:/vaults/test.vault',
      name: '  我的密码库  ',
      password: 'password123',
      autoLockMinutes: 15
    })
    expect(parsed.name).toBe('我的密码库')
  })

  it('拒绝空名称、过短主密码与非法自动锁定时间', () => {
    const base = {
      path: 'C:/vaults/test.vault',
      name: '库',
      password: 'password123',
      autoLockMinutes: 15
    }
    expect(createVaultInputSchema.safeParse({ ...base, name: '   ' }).success).toBe(false)
    expect(createVaultInputSchema.safeParse({ ...base, password: 'short' }).success).toBe(false)
    expect(createVaultInputSchema.safeParse({ ...base, autoLockMinutes: 10 }).success).toBe(false)
    expect(createVaultInputSchema.safeParse({ ...base, path: '' }).success).toBe(false)
  })
})

describe('其他入参校验', () => {
  it('解锁允许任意非空密码', () => {
    expect(unlockInputSchema.safeParse({ password: 'x' }).success).toBe(true)
    expect(unlockInputSchema.safeParse({ password: '' }).success).toBe(false)
  })
})

describe('payload 校验', () => {
  it('接受空密码库负载', () => {
    expect(vaultPayloadSchema.safeParse(validPayload()).success).toBe(true)
  })

  it('拒绝旧 schemaVersion 与非法类型', () => {
    const payload = validPayload()
    expect(vaultPayloadSchema.safeParse({ ...payload, schemaVersion: 1 }).success).toBe(false)

    const withCredential = {
      ...payload,
      credentials: [
        {
          id: randomUUID(),
          name: '示例',
          type: 'unknown',
          url: '',
          typeFields: {},
          imageId: null,
          categoryId: null,
          tagIds: [],
          notes: '',
          favorite: false,
          pinned: false,
          items: [],
          createdAt: '2026-12-17T00:00:00.000Z',
          updatedAt: '2026-12-17T00:00:00.000Z',
          lastUsedAt: null
        }
      ]
    }
    expect(vaultPayloadSchema.safeParse(withCredential).success).toBe(false)
  })

  it('保存入参要求完整 payload', () => {
    expect(saveVaultInputSchema.safeParse({ payload: validPayload() }).success).toBe(true)
    expect(saveVaultInputSchema.safeParse({ payload: { schemaVersion: 2 } }).success).toBe(false)
  })
})
