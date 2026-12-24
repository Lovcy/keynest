import { describe, expect, it } from 'vitest'
import { pruneUnusedImages, validatePayloadConsistency } from '@shared/payload-integrity'
import type { VaultPayload } from '@shared/types/vault'

const NOW = '2026-12-17T00:00:00.000Z'
const IMAGE_ID = 'a'.repeat(64)
const CATEGORY_ID = '11111111-1111-4111-8111-111111111111'
const TAG_ID = '22222222-2222-4222-8222-222222222222'
const CREDENTIAL_ID = '33333333-3333-4333-8333-333333333333'
const ITEM_ID = '44444444-4444-4444-8444-444444444444'

function validPayload(): VaultPayload {
  return {
    trash: [],
    schemaVersion: 4,
    vault: {
      id: '55555555-5555-4555-8555-555555555555',
      name: '测试密码库',
      createdAt: NOW,
      updatedAt: NOW,
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    categories: [{ id: CATEGORY_ID, name: '办公', builtin: false, order: 0 }],
    tags: [{ id: TAG_ID, name: '内部' }],
    images: {
      [IMAGE_ID]: {
        id: IMAGE_ID,
        mime: 'image/png',
        size: 3,
        sha256: IMAGE_ID,
        data: 'AAEC',
        createdAt: NOW
      }
    },
    credentials: [
      {
        id: CREDENTIAL_ID,
        name: '示例凭据',
        type: 'website',
        url: 'https://example.test/',
        typeFields: {},
        imageId: IMAGE_ID,
        categoryId: CATEGORY_ID,
        tagIds: [TAG_ID],
        notes: '',
        favorite: false,
        pinned: false,
        items: [
          {
            passwordHistory: [],
            id: ITEM_ID,
            name: '主号',
            username: 'user@example.test',
            password: '001234',
            notes: '',
            isDefault: true,
            createdAt: NOW,
            updatedAt: NOW
          }
        ],
        createdAt: NOW,
        updatedAt: NOW,
        lastUsedAt: null
      }
    ]
  }
}

function clone(payload: VaultPayload): VaultPayload {
  return structuredClone(payload)
}

describe('payload 一致性校验', () => {
  it('接受引用与唯一性完整的 payload', () => {
    expect(validatePayloadConsistency(validPayload())).toBe(true)
  })

  it('拒绝悬空的分类、标签与图片引用', () => {
    const category = clone(validPayload())
    category.credentials[0].categoryId = '99999999-9999-4999-8999-999999999999'
    expect(validatePayloadConsistency(category)).toBe(false)

    const tag = clone(validPayload())
    tag.credentials[0].tagIds = ['99999999-9999-4999-8999-999999999999']
    expect(validatePayloadConsistency(tag)).toBe(false)

    const image = clone(validPayload())
    image.credentials[0].imageId = 'b'.repeat(64)
    expect(validatePayloadConsistency(image)).toBe(false)
  })

  it('拒绝多个默认账号项', () => {
    const payload = clone(validPayload())
    payload.credentials[0].items.push({
      ...payload.credentials[0].items[0],
      id: '66666666-6666-4666-8666-666666666666',
      isDefault: true
    })
    expect(validatePayloadConsistency(payload)).toBe(false)
  })

  it('拒绝重复的凭据 ID 与账号项 ID', () => {
    const credential = clone(validPayload())
    credential.credentials.push({ ...credential.credentials[0] })
    expect(validatePayloadConsistency(credential)).toBe(false)

    const item = clone(validPayload())
    item.credentials[0].items.push({ ...item.credentials[0].items[0], isDefault: false })
    expect(validatePayloadConsistency(item)).toBe(false)
  })

  it('拒绝重复标签、重复分类名与不适用类型字段', () => {
    const duplicateTag = clone(validPayload())
    duplicateTag.credentials[0].tagIds.push(TAG_ID)
    expect(validatePayloadConsistency(duplicateTag)).toBe(false)

    const duplicateName = clone(validPayload())
    duplicateName.categories.push({
      id: '77777777-7777-4777-8777-777777777777',
      name: '  办公 ',
      builtin: false,
      order: 1
    })
    expect(validatePayloadConsistency(duplicateName)).toBe(false)

    const typeField = clone(validPayload())
    typeField.credentials[0].typeFields = { platform: 'Steam' }
    expect(validatePayloadConsistency(typeField)).toBe(false)
  })

  it('拒绝非法网址与图片键不一致', () => {
    const url = clone(validPayload())
    url.credentials[0].url = 'javascript:alert(1)'
    expect(validatePayloadConsistency(url)).toBe(false)

    const image = clone(validPayload())
    image.images[IMAGE_ID] = {
      ...image.images[IMAGE_ID],
      id: 'b'.repeat(64),
      sha256: 'b'.repeat(64)
    }
    expect(validatePayloadConsistency(image)).toBe(false)
  })

  it('只清理未被任何凭据引用的图片', () => {
    const payload = clone(validPayload())
    const unusedId = 'c'.repeat(64)
    payload.images[unusedId] = {
      ...payload.images[IMAGE_ID],
      id: unusedId,
      sha256: unusedId
    }
    const pruned = pruneUnusedImages(payload)
    expect(Object.keys(pruned.images)).toEqual([IMAGE_ID])
    expect(pruned.credentials).toEqual(payload.credentials)
  })

  it('没有未引用图片时返回原对象', () => {
    const payload = validPayload()
    expect(pruneUnusedImages(payload)).toBe(payload)
  })

  it('回收站中的凭据仍保留其图片引用', () => {
    const payload = clone(validPayload())
    const credential = payload.credentials[0]
    payload.credentials = []
    payload.trash = [{ id: '77777777-7777-4777-8777-777777777777', credential, deletedAt: NOW }]

    const pruned = pruneUnusedImages(payload)
    expect(Object.keys(pruned.images)).toEqual([IMAGE_ID])
    expect(pruned.trash).toHaveLength(1)
  })

  it('永久删除回收站条目后图片被清理', () => {
    const payload = clone(validPayload())
    payload.credentials = []
    payload.trash = []

    const pruned = pruneUnusedImages(payload)
    expect(Object.keys(pruned.images)).toEqual([])
  })
})
