import { describe, expect, it } from 'vitest'
import {
  STALE_PASSWORD_DAYS,
  WEAK_PASSWORD_MIN_LENGTH,
  auditPayload,
  type SecurityAuditReport,
  type SecurityRiskKind
} from '@shared/security-audit'
import type { Credential, CredentialItem, VaultPayload } from '@shared/types/vault'

const NOW = Date.UTC(2026, 11, 24, 0, 0, 0)
const DAY = 24 * 60 * 60 * 1000
const STRONG = 'Str0ng-Passw0rd!'

function iso(daysAgo: number): string {
  return new Date(NOW - daysAgo * DAY).toISOString()
}

function item(overrides: Partial<CredentialItem> = {}): CredentialItem {
  return {
    passwordHistory: [],
    id: 'item-1',
    name: '',
    username: 'user@example.test',
    password: STRONG,
    notes: '',
    isDefault: true,
    createdAt: iso(1),
    updatedAt: iso(1),
    ...overrides
  }
}

function credential(overrides: Partial<Credential> = {}): Credential {
  return {
    id: 'cred-1',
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
    createdAt: iso(10),
    updatedAt: iso(10),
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
      createdAt: iso(100),
      updatedAt: iso(1),
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    categories: [],
    tags: [],
    images: {},
    credentials
  }
}

function audit(credentials: Credential[]): SecurityAuditReport {
  return auditPayload(payload(credentials), NOW)
}

function kindsOf(report: SecurityAuditReport, itemId: string): SecurityRiskKind[] {
  return report.risks.filter((risk) => risk.itemId === itemId).map((risk) => risk.kind)
}

describe('弱密码检测', () => {
  it('长度小于 12 判为弱密码', () => {
    const report = audit([credential({ items: [item({ password: 'Ab1!xyz1234' })] })])
    expect(report.counts['weak-password']).toBe(1)
  })

  it('长度 12 且含字母与数字不判为弱密码', () => {
    const report = audit([credential({ items: [item({ password: 'Abcdefgh1234' })] })])
    expect(report.counts['weak-password']).toBe(0)
  })

  it('16 位纯数字判为弱密码', () => {
    const report = audit([credential({ items: [item({ password: '1234567890123456' })] })])
    expect(report.counts['weak-password']).toBe(1)
  })

  it('纯字母判为弱密码', () => {
    const report = audit([credential({ items: [item({ password: 'abcdefghijklmnop' })] })])
    expect(report.counts['weak-password']).toBe(1)
  })

  it('空密码不判为弱密码，只判为资料不完整', () => {
    const report = audit([credential({ items: [item({ password: '' })] })])
    expect(report.counts['weak-password']).toBe(0)
    expect(report.counts.incomplete).toBe(1)
  })

  it('银行卡 PIN 不判为弱密码', () => {
    const report = audit([credential({ type: 'bank-card', items: [item({ password: '001234' })] })])
    expect(report.counts['weak-password']).toBe(0)
  })

  it('弱密码阈值常量为 12', () => {
    expect(WEAK_PASSWORD_MIN_LENGTH).toBe(12)
  })
})

describe('重复密码检测', () => {
  it('跨凭据相同密码两条都标记', () => {
    const report = audit([
      credential({ id: 'cred-1', items: [item({ id: 'item-1', password: STRONG })] }),
      credential({ id: 'cred-2', items: [item({ id: 'item-2', password: STRONG })] })
    ])
    expect(report.counts['reused-password']).toBe(2)
    expect(kindsOf(report, 'item-1')).toContain('reused-password')
    expect(kindsOf(report, 'item-2')).toContain('reused-password')
  })

  it('同一凭据内两个账号项相同密码都标记', () => {
    const report = audit([
      credential({
        items: [
          item({ id: 'item-1', password: STRONG, isDefault: true }),
          item({ id: 'item-2', password: STRONG, isDefault: false })
        ]
      })
    ])
    expect(report.counts['reused-password']).toBe(2)
  })

  it('空密码不参与重复判定', () => {
    const report = audit([
      credential({ id: 'cred-1', items: [item({ id: 'item-1', password: '' })] }),
      credential({ id: 'cred-2', items: [item({ id: 'item-2', password: '' })] })
    ])
    expect(report.counts['reused-password']).toBe(0)
  })

  it('银行卡 PIN 不参与重复判定', () => {
    const report = audit([
      credential({
        id: 'cred-1',
        type: 'bank-card',
        items: [item({ id: 'item-1', password: '001234' })]
      }),
      credential({
        id: 'cred-2',
        type: 'bank-card',
        items: [item({ id: 'item-2', password: '001234' })]
      })
    ])
    expect(report.counts['reused-password']).toBe(0)
  })
})

describe('长期未更新检测', () => {
  it('正好 180 天标记', () => {
    const report = audit([credential({ items: [item({ updatedAt: iso(STALE_PASSWORD_DAYS) })] })])
    expect(report.counts['stale-password']).toBe(1)
  })

  it('179 天不标记', () => {
    const report = audit([credential({ items: [item({ updatedAt: iso(179) })] })])
    expect(report.counts['stale-password']).toBe(0)
  })

  it('未来时间戳不标记', () => {
    const report = audit([credential({ items: [item({ updatedAt: iso(-30) })] })])
    expect(report.counts['stale-password']).toBe(0)
  })

  it('空密码不判为长期未更新', () => {
    const report = audit([credential({ items: [item({ password: '', updatedAt: iso(400) })] })])
    expect(report.counts['stale-password']).toBe(0)
    expect(report.counts.incomplete).toBe(1)
  })

  it('银行卡 PIN 不判为长期未更新', () => {
    const report = audit([
      credential({
        type: 'bank-card',
        items: [item({ password: '001234', updatedAt: iso(400) })]
      })
    ])
    expect(report.counts['stale-password']).toBe(0)
  })
})

describe('资料不完整检测', () => {
  it('无账号项判为凭据级风险', () => {
    const report = audit([credential({ items: [] })])
    expect(report.counts.incomplete).toBe(1)
    expect(report.risks[0]).toMatchObject({ itemId: null, credentialId: 'cred-1' })
  })

  it('缺用户名判为资料不完整', () => {
    const report = audit([credential({ items: [item({ username: '' })] })])
    expect(report.counts.incomplete).toBe(1)
  })

  it('空密码判为资料不完整', () => {
    const report = audit([credential({ items: [item({ password: '' })] })])
    expect(report.counts.incomplete).toBe(1)
  })

  it('空网址但账号项完整不标记', () => {
    const report = audit([credential({ url: '', items: [item()] })])
    expect(report.counts.incomplete).toBe(0)
  })

  it('银行卡空 PIN 判为资料不完整', () => {
    const report = audit([credential({ type: 'bank-card', items: [item({ password: '' })] })])
    expect(report.counts.incomplete).toBe(1)
  })
})

describe('计数与结果结构', () => {
  it('分类计数各自独立', () => {
    const report = audit([
      credential({
        id: 'cred-1',
        items: [item({ id: 'item-1', password: '123456', updatedAt: iso(400) })]
      }),
      credential({
        id: 'cred-2',
        items: [item({ id: 'item-2', password: '123456' })]
      })
    ])
    expect(report.counts['weak-password']).toBe(2)
    expect(report.counts['reused-password']).toBe(2)
    expect(report.counts['stale-password']).toBe(1)
  })

  it('同一账号项命中多个类型时分别计数', () => {
    const report = audit([
      credential({
        id: 'cred-1',
        items: [item({ id: 'item-1', password: '123456', updatedAt: iso(400) })]
      }),
      credential({
        id: 'cred-2',
        items: [item({ id: 'item-2', password: '123456' })]
      })
    ])
    expect(kindsOf(report, 'item-1').sort()).toEqual([
      'reused-password',
      'stale-password',
      'weak-password'
    ])
  })

  it('空库返回零计数', () => {
    const report = audit([])
    expect(report.risks).toEqual([])
    expect(report.counts).toEqual({
      'weak-password': 0,
      'reused-password': 0,
      'stale-password': 0,
      incomplete: 0
    })
  })

  it('风险项不含密码原文', () => {
    const report = audit([credential({ items: [item({ password: '123456' })] })])
    expect(JSON.stringify(report)).not.toContain('123456')
  })
})
