import { describe, expect, it } from 'vitest'
import {
  CREDENTIAL_TYPE_LABELS,
  getCardLastFour,
  getCredentialSummary,
  getDiscardedTypeFields,
  getItemDisplayName,
  normalizeDefaultItems,
  pruneTypeFields,
  resolveSelectedItem
} from '@shared/credentials'
import type { Credential, CredentialItem } from '@shared/types/vault'

const NOW = '2026-12-17T00:00:00.000Z'

function item(overrides: Partial<CredentialItem> = {}): CredentialItem {
  return {
    passwordHistory: [],
    id: '3f8b3c2a-1d4e-4f60-8a9b-0c1d2e3f4a5b',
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
    id: '0f6c2c3e-8a1b-4c9e-9f7a-2b1d3e4f5a6b',
    name: '示例',
    type: 'website',
    url: '',
    typeFields: {},
    imageId: null,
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

describe('凭据类型规则', () => {
  it('提供六种类型的中文标签', () => {
    expect(Object.keys(CREDENTIAL_TYPE_LABELS)).toHaveLength(6)
    expect(CREDENTIAL_TYPE_LABELS['bank-card']).toBe('银行卡')
  })

  it('只保留目标类型允许且非空的专用字段', () => {
    expect(
      pruneTypeFields('game', { platform: 'Steam', bankName: '示例银行', holder: '' })
    ).toEqual({ platform: 'Steam' })
    expect(
      pruneTypeFields('bank-card', { bankName: '示例银行', cardNumber: '00001234', holder: '张三' })
    ).toEqual({ bankName: '示例银行', cardNumber: '00001234', holder: '张三' })
  })

  it('计算类型切换会丢弃的非空字段', () => {
    expect(
      getDiscardedTypeFields('website', {
        bankName: '示例银行',
        cardNumber: '00001234',
        holder: '',
        platform: ''
      })
    ).toEqual([
      { key: 'bankName', label: '银行名称', value: '示例银行' },
      { key: 'cardNumber', label: '卡号', value: '00001234' }
    ])
  })

  it('不丢弃目标类型允许的字段', () => {
    expect(getDiscardedTypeFields('game', { platform: 'Steam' })).toEqual([])
  })
})

describe('账号项规则', () => {
  it('多个默认项时以最后选择者为准', () => {
    const normalized = normalizeDefaultItems([
      item({ id: 'a', isDefault: true }),
      item({ id: 'b', isDefault: true }),
      item({ id: 'c', isDefault: false })
    ])
    expect(normalized.map((entry) => entry.isDefault)).toEqual([false, true, false])
  })

  it('密码与 PIN 原样保留', () => {
    const normalized = normalizeDefaultItems([item({ password: '001234', username: ' 保留空格 ' })])
    expect(normalized[0].password).toBe('001234')
    expect(normalized[0].username).toBe(' 保留空格 ')
  })

  it('优先明确选择，其次默认项，最后唯一项', () => {
    const first = item({ id: 'first', isDefault: false })
    const second = item({ id: 'second', isDefault: true })
    expect(resolveSelectedItem([first, second], 'first')?.id).toBe('first')
    expect(resolveSelectedItem([first, second], null)?.id).toBe('second')
    expect(resolveSelectedItem([first], null)?.id).toBe('first')
    expect(resolveSelectedItem([first, second], null)?.id).toBe('second')
    expect(resolveSelectedItem([first, { ...second, isDefault: false }], null)).toBeNull()
  })

  it('空名称显示为序号', () => {
    expect(getItemDisplayName(item({ name: '   ' }), 1)).toBe('账号 2')
    expect(getItemDisplayName(item({ name: '主号' }), 0)).toBe('主号')
  })
})

describe('凭据摘要', () => {
  it('优先显示网址 host', () => {
    expect(getCredentialSummary(credential({ url: 'https://Example.com:8443/login' }))).toBe(
      'example.com:8443'
    )
  })

  it('没有网址且无类型专属摘要时返回空字符串，不重复类型名', () => {
    expect(getCredentialSummary(credential({ url: '' }))).toBe('')
    expect(getCredentialSummary(credential({ type: 'email', url: '' }))).toBe('')
    expect(getCredentialSummary(credential({ type: 'software', url: '' }))).toBe('')
  })

  it('游戏没有平台时返回空字符串', () => {
    expect(getCredentialSummary(credential({ type: 'game', url: '' }))).toBe('')
  })

  it('银行卡只显示银行名称或末四位', () => {
    expect(
      getCredentialSummary(
        credential({
          type: 'bank-card',
          typeFields: { bankName: '示例银行', cardNumber: '00001234' }
        })
      )
    ).toBe('示例银行')
    expect(
      getCredentialSummary(
        credential({ type: 'bank-card', typeFields: { cardNumber: '00001234' } })
      )
    ).toBe('•••• 1234')
    expect(getCardLastFour('0000 1234')).toBe('1234')
  })

  it('摘要不包含用户名、密码、持卡人或备注', () => {
    const summary = getCredentialSummary(
      credential({
        type: 'bank-card',
        typeFields: { bankName: '示例银行', cardNumber: '00001234', holder: '张三' },
        items: [item({ username: 'user@example.test', password: '001234' })],
        notes: '这是备注全文'
      })
    )
    expect(summary).toBe('示例银行')
    for (const secret of ['user@example.test', '001234', '张三', '这是备注全文']) {
      expect(summary.includes(secret)).toBe(false)
    }
  })
})
