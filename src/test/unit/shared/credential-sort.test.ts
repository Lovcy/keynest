import { describe, expect, it } from 'vitest'
import { getFavoriteCredentials, sortCredentialsForHome } from '@shared/credentials'
import type { Credential } from '@shared/types/vault'

const NOW = '2026-12-18T00:00:00.000Z'

function credential(overrides: Partial<Credential> = {}): Credential {
  return {
    id: 'c1',
    name: '示例',
    type: 'website',
    url: '',
    typeFields: {},
    imageId: null,
    categoryId: null,
    tagIds: [],
    notes: '',
    favorite: false,
    pinned: false,
    items: [],
    createdAt: NOW,
    updatedAt: NOW,
    lastUsedAt: null,
    ...overrides
  }
}

describe('首页默认排序', () => {
  it('置顶优先，其余按创建时间倒序', () => {
    const credentials = [
      credential({
        id: 'old',
        name: '旧',
        createdAt: '2026-12-10T01:00:00.000Z',
        updatedAt: '2026-12-18T05:00:00.000Z'
      }),
      credential({
        id: 'new',
        name: '新',
        createdAt: '2026-12-17T01:00:00.000Z',
        updatedAt: '2026-12-18T01:00:00.000Z'
      }),
      credential({
        id: 'favorite',
        name: '收藏',
        favorite: true,
        createdAt: '2026-12-12T01:00:00.000Z'
      }),
      credential({
        id: 'pinned',
        name: '置顶',
        pinned: true,
        createdAt: '2026-12-01T01:00:00.000Z'
      })
    ]

    expect(sortCredentialsForHome(credentials).map((entry) => entry.id)).toEqual([
      'pinned',
      'new',
      'favorite',
      'old'
    ])
  })

  it('收藏不再影响排序，只按创建时间倒序', () => {
    const credentials = [
      credential({ id: 'a', favorite: true, createdAt: '2026-12-10T01:00:00.000Z' }),
      credential({ id: 'b', createdAt: '2026-12-15T01:00:00.000Z' })
    ]
    expect(sortCredentialsForHome(credentials).map((entry) => entry.id)).toEqual(['b', 'a'])
  })

  it('创建时间相同时按更新时间倒序，再按 ID 稳定排序', () => {
    const credentials = [
      credential({
        id: 'b',
        createdAt: '2026-12-10T01:00:00.000Z',
        updatedAt: '2026-12-10T01:00:00.000Z'
      }),
      credential({
        id: 'a',
        createdAt: '2026-12-10T01:00:00.000Z',
        updatedAt: '2026-12-10T01:00:00.000Z'
      }),
      credential({
        id: 'updated',
        createdAt: '2026-12-10T01:00:00.000Z',
        updatedAt: '2026-12-12T01:00:00.000Z'
      })
    ]
    expect(sortCredentialsForHome(credentials).map((entry) => entry.id)).toEqual([
      'updated',
      'a',
      'b'
    ])
  })
})

describe('收藏选择', () => {
  it('收藏返回全部收藏凭据', () => {
    const credentials = [
      credential({ id: 'a', favorite: true }),
      credential({ id: 'b' }),
      credential({ id: 'c', favorite: true })
    ]
    expect(getFavoriteCredentials(credentials).map((entry) => entry.id)).toEqual(['a', 'c'])
  })

  it('没有收藏时返回空数组', () => {
    expect(getFavoriteCredentials([credential({ id: 'a' })])).toEqual([])
  })
})
