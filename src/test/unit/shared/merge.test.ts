import { describe, expect, it } from 'vitest'
import { canonicalUrlKey } from '@shared/url'
import {
  applyOverwrite,
  detectImportConflicts,
  mergePayload,
  normalizeAccountKey
} from '@shared/merge'
import type {
  Category,
  Credential,
  CredentialItem,
  ImageAsset,
  Tag,
  VaultPayload
} from '@shared/types/vault'

const NOW = '2026-12-19T00:00:00.000Z'

function item(overrides: Partial<CredentialItem> = {}): CredentialItem {
  return {
    passwordHistory: [],
    id: 'i1',
    name: '主号',
    username: 'User@Example.test',
    password: 'secret',
    notes: '',
    isDefault: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides
  }
}

function credential(overrides: Partial<Credential> = {}): Credential {
  return {
    id: 'c1',
    name: '示例网站',
    type: 'website',
    url: 'https://example.test/login',
    typeFields: {},
    imageId: null,
    categoryId: null,
    tagIds: [],
    notes: '',
    favorite: false,
    pinned: false,
    items: [item()],
    createdAt: NOW,
    updatedAt: NOW,
    lastUsedAt: null,
    ...overrides
  }
}

function category(id: string, name: string): Category {
  return { id, name, builtin: true, order: 0 }
}

function tag(id: string, name: string): Tag {
  return { id, name }
}

function image(id: string): ImageAsset {
  return {
    id,
    mime: 'image/png',
    size: 3,
    sha256: id,
    data: 'AAAA',
    createdAt: NOW
  }
}

function payload(overrides: Partial<VaultPayload> = {}): VaultPayload {
  return {
    trash: [],
    schemaVersion: 4,
    vault: {
      id: 'vault-1',
      name: '当前密码库',
      createdAt: NOW,
      updatedAt: NOW,
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    categories: [category('cat-current', '办公')],
    tags: [tag('tag-current', '工作')],
    images: {},
    credentials: [credential()],
    ...overrides
  }
}

function counterIds(): () => string {
  let index = 0
  return () => {
    index += 1
    return `new-${index}`
  }
}

describe('canonicalUrlKey', () => {
  it('忽略协议与 host 大小写、末尾斜杠、query 与 hash', () => {
    expect(canonicalUrlKey('HTTPS://WWW.Example.COM/Login/?from=mail#top')).toBe(
      'https://example.com/Login'
    )
  })

  it('www 前缀视为同一网站', () => {
    expect(canonicalUrlKey('https://www.example.com/login')).toBe(
      canonicalUrlKey('https://example.com/login')
    )
  })

  it('同域名不同路径不合并', () => {
    expect(canonicalUrlKey('https://example.com/admin')).not.toBe(
      canonicalUrlKey('https://example.com/portal')
    )
  })

  it('保留非默认端口', () => {
    expect(canonicalUrlKey('http://example.test:8080/login')).toBe('http://example.test:8080/login')
  })

  it('空值与非法网址返回 null', () => {
    expect(canonicalUrlKey('')).toBeNull()
    expect(canonicalUrlKey('   ')).toBeNull()
    expect(canonicalUrlKey('javascript:alert(1)')).toBeNull()
    expect(canonicalUrlKey('ftp://example.test')).toBeNull()
  })
})

describe('normalizeAccountKey', () => {
  it('用户名按 NFKC、去首尾空白与小写规范化', () => {
    expect(normalizeAccountKey(item({ username: '  Ｕｓｅｒ@Ｅｘａｍｐｌｅ.test  ' }))).toBe(
      'user@example.test'
    )
  })

  it('用户名为空时退化为账号项名称', () => {
    expect(normalizeAccountKey(item({ username: '', name: '  Main  ' }))).toBe('main')
  })

  it('用户名与名称都为空时返回空键', () => {
    expect(normalizeAccountKey(item({ username: '', name: '' }))).toBe('')
  })
})

describe('detectImportConflicts', () => {
  it('按类型与规范化 URL 识别网站与账号冲突', () => {
    const incoming = payload({
      credentials: [
        credential({
          id: 'incoming-1',
          name: '导入网站',
          url: 'https://www.example.test/login/?from=mail',
          items: [
            item({ id: 'incoming-item', username: 'user@example.test' }),
            item({ id: 'incoming-new', username: 'other@example.test' })
          ]
        })
      ]
    })

    const report = detectImportConflicts(payload(), incoming)
    expect(report.sites).toHaveLength(1)
    const [site] = report.sites
    expect(site.host).toBe('example.test')
    expect(site.currentName).toBe('示例网站')
    expect(site.incomingName).toBe('导入网站')
    expect(site.accountConflicts).toHaveLength(1)
    expect(site.accountConflicts[0].maskedUsername).toBe('u***@example.test')
  })

  it('不同类型、不同路径、无网址与不同端口不冲突', () => {
    const base = payload({ credentials: [credential()] })
    const noConflict = payload({
      credentials: [
        credential({ id: 'c2', type: 'email' }),
        credential({ id: 'c3', url: 'https://example.test/portal' }),
        credential({ id: 'c4', url: '' }),
        credential({ id: 'c5', url: 'https://example.test:8443/login' })
      ]
    })
    expect(detectImportConflicts(base, noConflict).sites).toEqual([])
  })
})

describe('applyOverwrite', () => {
  it('保留当前 ID、创建时间与设置，替换导入数据', () => {
    const incoming = payload({
      vault: {
        ...payload().vault,
        id: 'vault-imported',
        name: '导入密码库',
        createdAt: '2025-01-01T00:00:00.000Z',
        revision: 8,
        lastExportedAt: '2026-12-18T00:00:00.000Z',
        settings: { autoLockMinutes: 5, clipboardClearSeconds: 60 }
      },
      credentials: [credential({ id: 'incoming', name: '导入网站' })]
    })

    const merged = applyOverwrite(payload(), incoming, { keepCurrentName: false })
    expect(merged.vault.id).toBe('vault-1')
    expect(merged.vault.createdAt).toBe(NOW)
    expect(merged.vault.name).toBe('导入密码库')
    expect(merged.vault.settings).toEqual({ autoLockMinutes: 15, clipboardClearSeconds: 30 })
    expect(merged.vault.revision).toBe(2)
    expect(merged.vault.lastExportedAt).toBe('2026-12-18T00:00:00.000Z')
    expect(merged.credentials[0].id).toBe('incoming')
  })

  it('可选择保留当前名称', () => {
    const incoming = payload({ vault: { ...payload().vault, name: '导入密码库' } })
    expect(applyOverwrite(payload(), incoming, { keepCurrentName: true }).vault.name).toBe(
      '当前密码库'
    )
  })

  it('覆盖导入保留当前回收站并忽略导入的回收站', () => {
    const current = payload({
      trash: [{ id: 't-current', credential: credential({ id: 'c-current' }), deletedAt: NOW }]
    })
    const incoming = payload({
      trash: [{ id: 't-incoming', credential: credential({ id: 'c-incoming' }), deletedAt: NOW }]
    })

    const merged = applyOverwrite(current, incoming, { keepCurrentName: false })
    expect(merged.trash.map((entry) => entry.id)).toEqual(['t-current'])
  })
})

describe('mergePayload', () => {
  it('无冲突时生成新 ID 并复用分类、标签与图片', () => {
    const incoming = payload({
      categories: [category('cat-incoming', ' 办公 ')],
      tags: [tag('tag-incoming', '工作')],
      images: { ['a'.repeat(64)]: image('a'.repeat(64)) },
      credentials: [
        credential({
          id: 'incoming',
          url: 'https://other.test/login',
          categoryId: 'cat-incoming',
          tagIds: ['tag-incoming'],
          imageId: 'a'.repeat(64),
          items: [item({ id: 'incoming-item' })]
        })
      ]
    })

    const result = mergePayload(
      payload(),
      incoming,
      { strategy: 'merge', siteResolutions: {}, accountResolutions: {} },
      counterIds()
    )

    expect(result.stats).toEqual({
      addedCredentials: 1,
      updatedCredentials: 0,
      skippedCredentials: 0,
      addedItems: 1,
      addedImages: 1
    })
    const added = result.payload.credentials[1]
    expect(added.id).not.toBe('incoming')
    expect(added.items[0].id).not.toBe('incoming-item')
    expect(added.categoryId).toBe('cat-current')
    expect(added.tagIds).toEqual(['tag-current'])
    expect(result.payload.categories).toHaveLength(1)
    expect(result.payload.tags).toHaveLength(1)
    expect(result.payload.images['a'.repeat(64)]).toBeDefined()
    expect(result.payload.vault.revision).toBe(2)
  })

  it('保留当前策略跳过冲突凭据', () => {
    const incoming = payload({ credentials: [credential({ id: 'incoming' })] })
    const result = mergePayload(
      payload(),
      incoming,
      { strategy: 'merge', siteResolutions: {}, accountResolutions: {} },
      counterIds()
    )
    expect(result.stats.skippedCredentials).toBe(1)
    expect(result.payload.credentials).toHaveLength(1)
  })

  it('使用导入策略替换字段并保留当前 ID 与默认项', () => {
    const current = payload({
      credentials: [
        credential({
          id: 'current-id',
          name: '当前名称',
          notes: '当前备注',
          items: [item({ id: 'current-item', password: 'old-secret' })]
        })
      ]
    })
    const incoming = payload({
      credentials: [
        credential({
          id: 'incoming',
          name: '导入名称',
          notes: '导入备注',
          favorite: true,
          pinned: true,
          items: [item({ id: 'incoming-item', password: 'new-secret', isDefault: false })]
        })
      ]
    })
    const siteKey = 'website:https://example.test/login'
    const result = mergePayload(
      current,
      incoming,
      {
        strategy: 'merge',
        siteResolutions: { [siteKey]: 'use-import' },
        accountResolutions: {
          [`${siteKey}|user@example.test`]: 'use-import'
        }
      },
      counterIds()
    )

    const merged = result.payload.credentials[0]
    expect(merged.id).toBe('current-id')
    expect(merged.createdAt).toBe(NOW)
    expect(merged.name).toBe('导入名称')
    expect(merged.notes).toBe('导入备注')
    expect(merged.favorite).toBe(true)
    expect(merged.pinned).toBe(true)
    expect(merged.items[0].id).toBe('current-item')
    expect(merged.items[0].password).toBe('new-secret')
    expect(merged.items[0].isDefault).toBe(true)
    expect(result.stats.updatedCredentials).toBe(1)
  })

  it('使用导入策略覆盖密码时把旧密码记入历史', () => {
    const siteKey = 'website:https://example.test/login'
    const result = mergePayload(
      payload({
        credentials: [
          credential({
            id: 'current-id',
            items: [item({ id: 'current-item', password: 'old-secret' })]
          })
        ]
      }),
      payload({
        credentials: [
          credential({
            id: 'incoming',
            items: [item({ id: 'incoming-item', password: 'new-secret', isDefault: false })]
          })
        ]
      }),
      {
        strategy: 'merge',
        siteResolutions: { [siteKey]: 'use-import' },
        accountResolutions: { [`${siteKey}|user@example.test`]: 'use-import' }
      },
      counterIds()
    )

    const mergedItem = result.payload.credentials[0].items[0]
    expect(mergedItem.password).toBe('new-secret')
    expect(mergedItem.passwordHistory).toHaveLength(1)
    expect(mergedItem.passwordHistory[0]?.value).toBe('old-secret')
  })

  it('银行卡 PIN 覆盖不记录历史', () => {
    const siteKey = 'bank-card:https://example.test/login'
    const result = mergePayload(
      payload({
        credentials: [
          credential({
            id: 'current-id',
            type: 'bank-card',
            items: [item({ id: 'current-item', password: '001234' })]
          })
        ]
      }),
      payload({
        credentials: [
          credential({
            id: 'incoming',
            type: 'bank-card',
            items: [item({ id: 'incoming-item', password: '001235', isDefault: false })]
          })
        ]
      }),
      {
        strategy: 'merge',
        siteResolutions: { [siteKey]: 'use-import' },
        accountResolutions: { [`${siteKey}|user@example.test`]: 'use-import' }
      },
      counterIds()
    )

    const mergedItem = result.payload.credentials[0].items[0]
    expect(mergedItem.password).toBe('001235')
    expect(mergedItem.passwordHistory).toEqual([])
  })

  it('导入新增账号项保留历史并裁剪到上限', () => {
    const siteKey = 'website:https://example.test/login'
    const history = Array.from({ length: 12 }, (_, index) => ({
      id: `h${index}`,
      value: `v${index}`,
      changedAt: NOW
    }))
    const result = mergePayload(
      payload(),
      payload({
        credentials: [
          credential({
            id: 'incoming',
            items: [
              item({
                id: 'incoming-item',
                username: 'new-user@example.test',
                password: 'imported-secret',
                passwordHistory: history
              })
            ]
          })
        ]
      }),
      { strategy: 'merge', siteResolutions: { [siteKey]: 'use-import' }, accountResolutions: {} },
      counterIds()
    )

    const added = result.payload.credentials[0].items.find(
      (entry) => entry.username === 'new-user@example.test'
    )
    expect(added?.passwordHistory).toHaveLength(10)
    expect(added?.passwordHistory[0]?.id).toBe('h0')
  })

  it('账号两者都保留时追加导入账号', () => {
    const siteKey = 'website:https://example.test/login'
    const result = mergePayload(
      payload(),
      payload({
        credentials: [credential({ items: [item({ id: 'incoming-item', name: '主号' })] })]
      }),
      {
        strategy: 'merge',
        siteResolutions: { [siteKey]: 'use-import' },
        accountResolutions: { [`${siteKey}|user@example.test`]: 'keep-both' }
      },
      counterIds()
    )

    const items = result.payload.credentials[0].items
    expect(items).toHaveLength(2)
    expect(items[1].name).toBe('主号（导入）')
    expect(items[1].id).not.toBe('incoming-item')
    expect(result.stats.addedItems).toBe(1)
  })

  it('网站两者都保留时生成新凭据并追加后缀', () => {
    const siteKey = 'website:https://example.test/login'
    const result = mergePayload(
      payload(),
      payload({ credentials: [credential({ id: 'incoming' })] }),
      {
        strategy: 'merge',
        siteResolutions: { [siteKey]: 'keep-both' },
        accountResolutions: {}
      },
      counterIds()
    )

    expect(result.payload.credentials).toHaveLength(2)
    expect(result.payload.credentials[1].name).toBe('示例网站（导入）')
    expect(result.payload.credentials[1].id).not.toBe('incoming')
    expect(result.stats.addedCredentials).toBe(1)
  })

  it('当前无默认项时采用导入默认账号', () => {
    const current = payload({
      credentials: [credential({ items: [item({ isDefault: false })] })]
    })
    const incoming = payload({
      credentials: [credential({ items: [item({ password: 'new-secret', isDefault: true })] })]
    })
    const siteKey = 'website:https://example.test/login'
    const result = mergePayload(
      current,
      incoming,
      {
        strategy: 'merge',
        siteResolutions: { [siteKey]: 'use-import' },
        accountResolutions: { [`${siteKey}|user@example.test`]: 'use-import' }
      },
      counterIds()
    )

    expect(result.payload.credentials[0].items[0].isDefault).toBe(true)
    expect(result.payload.credentials[0].items[0].password).toBe('new-secret')
  })

  it('合并导入保留当前回收站并忽略导入的回收站', () => {
    const current = payload({
      trash: [{ id: 't-current', credential: credential({ id: 'c-current' }), deletedAt: NOW }]
    })
    const incoming = payload({
      trash: [{ id: 't-incoming', credential: credential({ id: 'c-incoming' }), deletedAt: NOW }],
      credentials: [credential({ id: 'incoming', name: '导入网站' })]
    })

    const result = mergePayload(
      current,
      incoming,
      { strategy: 'merge', siteResolutions: {}, accountResolutions: {} },
      counterIds()
    )
    expect(result.payload.trash.map((entry) => entry.id)).toEqual(['t-current'])
  })
})
