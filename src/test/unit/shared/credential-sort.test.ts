import { describe, expect, it } from 'vitest'
import {
  getFavoriteCredentials,
  getRecentCredentials,
  sortCredentialsForHome
} from '@shared/credentials'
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
  it('按置顶、收藏、最近使用、更新时间依次排序', () => {
    const credentials = [
      credential({ id: 'base', name: '普通', updatedAt: '2026-12-18T01:00:00.000Z' }),
      credential({ id: 'updated', name: '更新', updatedAt: '2026-12-18T05:00:00.000Z' }),
      credential({
        id: 'recent',
        name: '最近',
        updatedAt: '2026-12-18T02:00:00.000Z',
        lastUsedAt: '2026-12-18T04:00:00.000Z'
      }),
      credential({
        id: 'favorite',
        name: '收藏',
        favorite: true,
        updatedAt: '2026-12-18T03:00:00.000Z'
      }),
      credential({ id: 'pinned', name: '置顶', pinned: true })
    ]

    expect(sortCredentialsForHome(credentials).map((entry) => entry.id)).toEqual([
      'pinned',
      'favorite',
      'recent',
      'updated',
      'base'
    ])
  })

  it('空 lastUsedAt 排在有效值之后，并稳定按 ID 排序', () => {
    const credentials = [
      credential({ id: 'b', name: '同时间', lastUsedAt: null }),
      credential({ id: 'a', name: '同时间', lastUsedAt: null }),
      credential({ id: 'used', name: '已使用', lastUsedAt: '2026-12-18T01:00:00.000Z' })
    ]
    expect(sortCredentialsForHome(credentials).map((entry) => entry.id)).toEqual(['used', 'a', 'b'])
  })
})

describe('收藏与最近使用选择', () => {
  it('收藏返回全部收藏凭据', () => {
    const credentials = [
      credential({ id: 'a', favorite: true }),
      credential({ id: 'b' }),
      credential({ id: 'c', favorite: true })
    ]
    expect(getFavoriteCredentials(credentials).map((entry) => entry.id)).toEqual(['a', 'c'])
  })

  it('最近使用按时间降序最多返回 6 条', () => {
    const credentials = Array.from({ length: 8 }, (_, index) =>
      credential({
        id: `c${index}`,
        lastUsedAt: `2026-12-18T0${index}:00:00.000Z`
      })
    )
    expect(getRecentCredentials(credentials).map((entry) => entry.id)).toEqual([
      'c7',
      'c6',
      'c5',
      'c4',
      'c3',
      'c2'
    ])
    expect(getRecentCredentials(credentials, 2).map((entry) => entry.id)).toEqual(['c7', 'c6'])
  })

  it('没有收藏或最近使用记录时返回空数组', () => {
    const credentials = [credential({ id: 'a' })]
    expect(getFavoriteCredentials(credentials)).toEqual([])
    expect(getRecentCredentials(credentials)).toEqual([])
  })
})
