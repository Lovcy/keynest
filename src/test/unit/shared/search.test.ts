import { describe, expect, it } from 'vitest'
import {
  buildSearchIndex,
  countCredentialFacets,
  hasSearchCriteria,
  normalizeSearchText,
  searchCredentials
} from '@shared/search'
import type { Credential, CredentialItem, VaultPayload } from '@shared/types/vault'

const NOW = '2026-12-18T00:00:00.000Z'

function item(overrides: Partial<CredentialItem> = {}): CredentialItem {
  return {
    passwordHistory: [],
    id: 'i1',
    name: '',
    username: '',
    password: '',
    notes: '',
    isDefault: false,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides
  }
}

function credential(overrides: Partial<Credential> = {}): Credential {
  return {
    id: 'c1',
    name: '示例凭据',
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

function payload(credentials: Credential[]): VaultPayload {
  return {
    trash: [],
    schemaVersion: 4,
    vault: {
      id: 'vault-1',
      name: '测试密码库',
      createdAt: NOW,
      updatedAt: NOW,
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    categories: [
      { id: 'cat-office', name: '办公', builtin: true, order: 0 },
      { id: 'cat-finance', name: '财务', builtin: false, order: 1 }
    ],
    tags: [
      { id: 'tag-internal', name: '内部' },
      { id: 'tag-important', name: '重要' }
    ],
    images: {},
    credentials
  }
}

function ids(query: string, credentials: Credential[]): string[] {
  return searchCredentials(buildSearchIndex(payload(credentials)), { query }).map(
    (match) => match.credentialId
  )
}

describe('搜索索引字段范围', () => {
  it('覆盖普通字段与类型标签', () => {
    const bank = credential({
      id: 'bank',
      name: '工资卡',
      type: 'bank-card',
      url: 'https://bank.example.test/login',
      typeFields: { bankName: '示例银行', cardNumber: '6225880000001234', holder: '张三' },
      categoryId: 'cat-office',
      tagIds: ['tag-internal'],
      notes: '运维备用',
      items: [
        item({
          name: '主号',
          username: 'admin@example.test',
          password: 'secret-123',
          notes: '夜间使用'
        })
      ]
    })
    const game = credential({
      id: 'game',
      name: '游戏主号',
      type: 'game',
      typeFields: { platform: 'Steam' }
    })

    for (const query of [
      '工资卡',
      '银行卡',
      'bank.example.test',
      '示例银行',
      '办公',
      '内部',
      '运维备用',
      '主号',
      'admin@example.test',
      '夜间使用',
      'Steam'
    ]) {
      expect(ids(query, [bank, game]), query).toContain(query === 'Steam' ? 'game' : 'bank')
    }
  })

  it('密码、PIN、卡号和持卡人永不进入索引', () => {
    const bank = credential({
      id: 'bank',
      name: '工资卡',
      type: 'bank-card',
      typeFields: {
        bankName: '示例银行',
        cardNumber: '6225880000001234',
        holder: '张三'
      },
      items: [item({ password: '001234' }), item({ id: 'i2', password: 'S3cr3t-Unique' })]
    })
    const index = buildSearchIndex(payload([bank]))

    for (const query of ['6225880000001234', '张三', '001234', 'S3cr3t-Unique']) {
      expect(searchCredentials(index, { query })).toEqual([])
    }
    expect(JSON.stringify(index)).not.toContain('6225880000001234')
    expect(JSON.stringify(index)).not.toContain('张三')
    expect(JSON.stringify(index)).not.toContain('001234')
    expect(JSON.stringify(index)).not.toContain('S3cr3t-Unique')
  })
})

describe('关键词规范化与匹配', () => {
  it('忽略大小写和全半角', () => {
    const target = credential({ id: 'c1', name: 'ＡＢＣ 公司', url: 'https://Example.test' })
    expect(ids('abc 公司', [target])).toEqual(['c1'])
    expect(ids('EXAMPLE.TEST', [target])).toEqual(['c1'])
    expect(normalizeSearchText('  ＡＢＣ   Company  ')).toBe('abc company')
  })

  it('多个关键词必须全部命中', () => {
    const target = credential({ id: 'c1', name: 'Portal', notes: '内部备用' })
    expect(ids('portal 内部', [target])).toEqual(['c1'])
    expect(ids('portal 财务', [target])).toEqual([])
  })

  it('空查询保留筛选结果', () => {
    const bank = credential({ id: 'bank', type: 'bank-card' })
    const site = credential({ id: 'site', type: 'website' })
    expect(ids('   ', [bank, site])).toEqual(['bank', 'site'])
    expect(hasSearchCriteria({ query: '   ' })).toBe(false)
  })
})

describe('筛选数量统计', () => {
  it('按全库固定总数统计类型、分类与标签', () => {
    const bank = credential({
      id: 'bank',
      type: 'bank-card',
      categoryId: 'cat-office',
      tagIds: ['tag-internal', 'tag-important']
    })
    const site = credential({
      id: 'site',
      type: 'website',
      categoryId: 'cat-finance',
      tagIds: ['tag-internal']
    })

    const counts = countCredentialFacets([bank, site])

    expect(counts.byType).toEqual({
      website: 1,
      email: 0,
      game: 0,
      software: 0,
      'bank-card': 1,
      other: 0
    })
    expect(counts.byCategory).toEqual({ 'cat-office': 1, 'cat-finance': 1 })
    expect(counts.byTag).toEqual({ 'tag-internal': 2, 'tag-important': 1 })
  })

  it('空列表时所有类型为 0，分类与标签为空', () => {
    const counts = countCredentialFacets([])

    expect(Object.values(counts.byType)).toEqual([0, 0, 0, 0, 0, 0])
    expect(counts.byCategory).toEqual({})
    expect(counts.byTag).toEqual({})
  })
})

describe('类型、分类与标签筛选', () => {
  const bank = credential({
    id: 'bank',
    type: 'bank-card',
    categoryId: 'cat-office',
    tagIds: ['tag-internal', 'tag-important']
  })
  const site = credential({
    id: 'site',
    type: 'website',
    categoryId: 'cat-finance',
    tagIds: ['tag-internal']
  })
  const game = credential({
    id: 'game',
    type: 'game',
    categoryId: 'cat-office',
    tagIds: ['tag-important']
  })
  const index = buildSearchIndex(payload([bank, site, game]))

  it('类型与分类组合', () => {
    expect(
      searchCredentials(index, { type: 'bank-card' }).map((match) => match.credentialId)
    ).toEqual(['bank'])
    expect(searchCredentials(index, { categoryId: 'cat-finance' })).toHaveLength(1)
    expect(searchCredentials(index, { type: 'game', categoryId: 'cat-finance' })).toEqual([])
  })

  it('多个标签全部命中', () => {
    expect(
      searchCredentials(index, { tagIds: ['tag-internal', 'tag-important'] }).map(
        (match) => match.credentialId
      )
    ).toEqual(['bank'])
    expect(hasSearchCriteria({ tagIds: ['tag-internal'] })).toBe(true)
  })
})

describe('搜索结果排序', () => {
  it('名称完全匹配、前缀、包含、其他字段依次排列', () => {
    const credentials = [
      credential({ id: 'other', name: 'Zulu', notes: 'alpha' }),
      credential({ id: 'item', name: 'ItemOnly', items: [item({ name: 'alpha' })] }),
      credential({ id: 'contains', name: 'My Alpha' }),
      credential({ id: 'prefix', name: 'Alpha Portal' }),
      credential({ id: 'exact', name: 'Alpha' }),
      credential({ id: 'pinned', name: 'PinnedOther', notes: 'alpha', pinned: true })
    ]

    expect(ids('alpha', credentials)).toEqual([
      'exact',
      'prefix',
      'contains',
      'item',
      'pinned',
      'other'
    ])
  })

  it('相同匹配度按名称升序并稳定按 ID 排序', () => {
    const byName = [
      credential({ id: 'b', name: 'Bravo', notes: 'alpha' }),
      credential({ id: 'a', name: 'Alpha', notes: 'alpha' })
    ]
    expect(ids('alpha', byName)).toEqual(['a', 'b'])

    const sameName = [
      credential({ id: 'b', name: 'Same', notes: 'alpha' }),
      credential({ id: 'a', name: 'Same', notes: 'alpha' })
    ]
    expect(ids('alpha', sameName)).toEqual(['a', 'b'])
  })
})

describe('命中账号项', () => {
  const target = credential({
    id: 'c1',
    name: 'Portal',
    items: [
      item({ id: 'named', name: '主号', username: 'user@example.test' }),
      item({ id: 'unnamed', name: '', username: 'second@example.test' })
    ]
  })
  const index = buildSearchIndex(payload([target]))

  it('返回具名或空名称的命中账号项', () => {
    expect(searchCredentials(index, { query: '主号' })[0].matchedItem).toEqual({
      id: 'named',
      name: '主号'
    })
    expect(searchCredentials(index, { query: 'second@example.test' })[0].matchedItem).toEqual({
      id: 'unnamed',
      name: ''
    })
  })

  it('仅命中凭据字段时不标注账号项且结果不含用户名', () => {
    const match = searchCredentials(index, { query: 'Portal' })[0]
    expect(match.matchedItem).toBeNull()
    expect(JSON.stringify(match)).not.toContain('user@example.test')
  })
})

describe('搜索性能', () => {
  it('500 条凭据、1000 个账号项的构建与查询保持在 50ms 内', () => {
    const credentials = Array.from({ length: 500 }, (_, index) =>
      credential({
        id: `c${index}`,
        name: `凭据 ${index}`,
        notes: index % 2 === 0 ? '内部备注 alpha' : '外部备注 beta',
        items: [
          item({ id: `i${index}-a`, name: '主号', username: `user${index}@example.test` }),
          item({ id: `i${index}-b`, name: '备用', username: `backup${index}@example.test` })
        ]
      })
    )
    const data = payload(credentials)

    // 并行跑测试时调度噪声会让单次墙钟测量偶发超限，取三次最小值仍能反映真实性能。
    let matches: ReturnType<typeof searchCredentials> = []
    const elapsed = Math.min(
      ...Array.from({ length: 3 }, () => {
        const started = performance.now()
        const index = buildSearchIndex(data)
        matches = searchCredentials(index, { query: 'alpha', type: null })
        return performance.now() - started
      })
    )

    expect(matches).toHaveLength(250)
    expect(elapsed).toBeLessThan(50)
  })
})
