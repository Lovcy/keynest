import { describe, expect, it } from 'vitest'
import { normalizeSaveTagNames, planBrowserSave } from '@shared/browser-save'
import type { SaveCredentialPayload } from '@shared/types/bridge'
import type { Credential, CredentialItem, VaultPayload } from '@shared/types/vault'

const NOW = '2026-12-25T00:00:00.000Z'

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
    categories: [],
    tags: [],
    images: {},
    credentials: [credential()],
    ...overrides
  }
}

function input(overrides: Partial<SaveCredentialPayload> = {}): SaveCredentialPayload {
  return {
    name: '示例网站',
    type: 'website',
    username: 'new@example.test',
    password: '001234',
    url: 'https://example.test/login',
    tagNames: [],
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

function deps(): { newId: () => string; now: () => string } {
  return { newId: counterIds(), now: () => NOW }
}

describe('planBrowserSave', () => {
  it('没有匹配凭据时新建', () => {
    const plan = planBrowserSave(payload(), input({ url: 'https://other.test' }), deps())

    expect(plan.status).toBe('created')
    expect(plan.credential?.items).toHaveLength(1)
    expect(plan.credential?.items[0]?.username).toBe('new@example.test')
    expect(plan.credential?.items[0]?.password).toBe('001234')
    expect(plan.credential?.items[0]?.isDefault).toBe(true)
  })

  it('新建时密码保留原始字符串', () => {
    const plan = planBrowserSave(
      payload(),
      input({ url: 'https://other.test', password: '  001234  ' }),
      deps()
    )

    expect(plan.credential?.items[0]?.password).toBe('  001234  ')
  })

  it('同站点不同用户名时并入既有凭据', () => {
    const plan = planBrowserSave(payload(), input(), deps())

    expect(plan.status).toBe('merged')
    expect(plan.credentialId).toBe('c1')
    expect(plan.credential?.items).toHaveLength(2)
    expect(plan.credential?.items[0]?.username).toBe('User@Example.test')
    expect(plan.credential?.items[1]?.username).toBe('new@example.test')
    expect(plan.credential?.updatedAt).toBe(NOW)
  })

  it('同站点同用户名时判定重复且不产生新数据', () => {
    const plan = planBrowserSave(payload(), input({ username: 'user@example.test' }), deps())

    expect(plan.status).toBe('duplicate')
    expect(plan.credentialId).toBe('c1')
    expect(plan.credential).toBeNull()
  })

  it('同站点同用户名但大小写与空格不同时仍判定重复', () => {
    const plan = planBrowserSave(payload(), input({ username: '  USER@example.test ' }), deps())

    expect(plan.status).toBe('duplicate')
  })

  it('站点 URL 末尾斜杠不影响判定', () => {
    const plan = planBrowserSave(payload(), input({ url: 'https://example.test/login/' }), deps())

    expect(plan.status).toBe('merged')
  })

  it('同 URL 不同类型时不合并', () => {
    const plan = planBrowserSave(payload(), input({ type: 'email' }), deps())

    expect(plan.status).toBe('created')
  })

  it('站点 URL 为空时按名称判定重复', () => {
    const plan = planBrowserSave(
      payload(),
      input({ url: '', username: 'user@example.test' }),
      deps()
    )

    expect(plan.status).toBe('duplicate')
  })

  it('站点 URL 为空且名称相同但用户名不同时并入', () => {
    const plan = planBrowserSave(payload(), input({ url: '' }), deps())

    expect(plan.status).toBe('merged')
    expect(plan.credentialId).toBe('c1')
  })

  it('站点 URL 为空且名称不同时新建', () => {
    const plan = planBrowserSave(payload(), input({ url: '', name: '另一个网站' }), deps())

    expect(plan.status).toBe('created')
  })

  it('不修改传入的 payload', () => {
    const current = payload()
    const snapshot = JSON.stringify(current)

    planBrowserSave(current, input(), deps())

    expect(JSON.stringify(current)).toBe(snapshot)
  })
})

describe('normalizeSaveTagNames', () => {
  it('按判重键去重并保留首次出现的写法', () => {
    expect(normalizeSaveTagNames(['Work', 'work', ' WORK ', '生活'])).toEqual(['Work', '生活'])
  })

  it('丢弃空名称与纯空白名称', () => {
    expect(normalizeSaveTagNames(['', '   ', '工作'])).toEqual(['工作'])
  })

  it('丢弃超长名称', () => {
    expect(normalizeSaveTagNames(['x'.repeat(33), '工作'])).toEqual(['工作'])
  })

  it('返回新建数组，不修改入参', () => {
    const names = ['工作']
    normalizeSaveTagNames(names)
    expect(names).toEqual(['工作'])
  })
})
