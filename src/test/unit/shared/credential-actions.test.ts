import { describe, expect, it } from 'vitest'
import {
  canQuickLogin,
  getCopyFields,
  getCopyFieldsForCard,
  getOpenableUrl
} from '@shared/credential-actions'
import type { Credential, CredentialItem } from '@shared/types/vault'

const NOW = '2026-12-18T00:00:00.000Z'

function item(overrides: Partial<CredentialItem> = {}): CredentialItem {
  return {
    passwordHistory: [],
    id: 'i1',
    name: '主号',
    username: 'user@example.test',
    password: 'secret-123',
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
    items: [item()],
    createdAt: NOW,
    updatedAt: NOW,
    lastUsedAt: null,
    ...overrides
  }
}

describe('getCopyFields 字段映射', () => {
  it.each(['website', 'game', 'software', 'other'] as const)('%s 类型使用“账号”标签', (type) => {
    const fields = getCopyFields(credential({ type }), item())
    expect(fields).toEqual([
      { kind: 'username', value: 'user@example.test', label: '账号' },
      { kind: 'password', value: 'secret-123', label: '密码' }
    ])
  })

  it('邮箱类型用户名使用“邮箱地址”标签', () => {
    const fields = getCopyFields(credential({ type: 'email' }), item())
    expect(fields[0]).toEqual({
      kind: 'username',
      value: 'user@example.test',
      label: '邮箱地址'
    })
  })

  it('银行卡提供卡号与 PIN，且卡号排在首位', () => {
    const fields = getCopyFields(
      credential({ type: 'bank-card', typeFields: { cardNumber: '00001234' } }),
      item({ username: '', password: '001234' })
    )
    expect(fields).toEqual([
      { kind: 'card-number', value: '00001234', label: '卡号' },
      { kind: 'pin', value: '001234', label: 'PIN' }
    ])
  })

  it('未选择账号项时银行卡仍可复制卡号', () => {
    const fields = getCopyFields(
      credential({ type: 'bank-card', typeFields: { cardNumber: '00001234' } }),
      null
    )
    expect(fields).toEqual([{ kind: 'card-number', value: '00001234', label: '卡号' }])
  })

  it('空字段不生成复制操作', () => {
    const fields = getCopyFields(
      credential({ type: 'website' }),
      item({ username: '', password: '' })
    )
    expect(fields).toEqual([])
    expect(getCopyFields(credential({ type: 'bank-card' }), null)).toEqual([])
  })
})

describe('getCopyFieldsForCard 卡片边界', () => {
  it('卡片不提供完整卡号，只保留 PIN', () => {
    const card = credential({ type: 'bank-card', typeFields: { cardNumber: '00001234' } })
    expect(getCopyFieldsForCard(card, item({ username: '', password: '001234' }))).toEqual([
      { kind: 'pin', value: '001234', label: 'PIN' }
    ])
  })

  it('非银行卡字段保持不变', () => {
    expect(getCopyFieldsForCard(credential(), item())).toEqual(getCopyFields(credential(), item()))
  })
})

describe('getOpenableUrl', () => {
  it('接受并规范化 HTTP/HTTPS 网址', () => {
    expect(getOpenableUrl(credential({ url: 'example.test/login' }))).toBe(
      'https://example.test/login'
    )
    expect(getOpenableUrl(credential({ url: 'http://example.test' }))).toBe('http://example.test/')
  })

  it('空值与非法协议返回 null', () => {
    expect(getOpenableUrl(credential({ url: '' }))).toBeNull()
    expect(getOpenableUrl(credential({ url: '   ' }))).toBeNull()
    expect(getOpenableUrl(credential({ url: 'javascript:alert(1)' }))).toBeNull()
    expect(getOpenableUrl(credential({ url: 'ftp://example.test' }))).toBeNull()
  })
})

describe('canQuickLogin', () => {
  it('要求有效网址与非空用户名', () => {
    expect(canQuickLogin(credential({ url: 'example.test' }), item())).toBe(true)
    expect(canQuickLogin(credential({ url: '' }), item())).toBe(false)
    expect(canQuickLogin(credential({ url: 'example.test' }), item({ username: '' }))).toBe(false)
    expect(canQuickLogin(credential({ url: 'example.test' }), null)).toBe(false)
  })
})
