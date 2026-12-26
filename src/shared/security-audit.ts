/**
 * 本地安全检测纯函数。
 *
 * 只读当前 payload，不发起网络请求、不写日志、不持久化结果。
 * 银行卡 PIN 与密码共用 `CredentialItem.password`，因此按 `credential.type` 区分。
 */
import type { Credential, CredentialItem, VaultPayload } from './types/vault'

/** 弱密码长度阈值：小于该长度判为弱密码。 */
export const WEAK_PASSWORD_MIN_LENGTH = 12

/** 长期未更新阈值（天）。 */
export const STALE_PASSWORD_DAYS = 180

const STALE_PASSWORD_MS = STALE_PASSWORD_DAYS * 24 * 60 * 60 * 1000

export type SecurityRiskKind = 'weak-password' | 'reused-password' | 'stale-password' | 'incomplete'

export const SECURITY_RISK_KINDS: readonly SecurityRiskKind[] = [
  'weak-password',
  'reused-password',
  'stale-password',
  'incomplete'
]

export interface SecurityRisk {
  credentialId: string
  credentialName: string
  /** 凭据级风险（无账号项）为 null。 */
  itemId: string | null
  itemName: string
  kind: SecurityRiskKind
}

export interface SecurityAuditReport {
  risks: SecurityRisk[]
  counts: Record<SecurityRiskKind, number>
}

function emptyCounts(): Record<SecurityRiskKind, number> {
  return { 'weak-password': 0, 'reused-password': 0, 'stale-password': 0, incomplete: 0 }
}

function isBankCard(credential: Credential): boolean {
  return credential.type === 'bank-card'
}

function isWeakPassword(password: string): boolean {
  if (password.length < WEAK_PASSWORD_MIN_LENGTH) return true
  if (/^[0-9]+$/.test(password)) return true
  if (/^[A-Za-z]+$/.test(password)) return true
  return false
}

function parseTimestamp(value: string): number | null {
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? null : parsed
}

function riskOf(
  credential: Credential,
  item: CredentialItem | null,
  kind: SecurityRiskKind
): SecurityRisk {
  return {
    credentialId: credential.id,
    credentialName: credential.name,
    itemId: item ? item.id : null,
    itemName: item ? item.name : '',
    kind
  }
}

/**
 * 对当前 payload 做一次完整检测。
 *
 * `now` 为毫秒时间戳，由调用方注入以便测试固定时间。
 */
export function auditPayload(payload: VaultPayload, now: number): SecurityAuditReport {
  const risks: SecurityRisk[] = []
  const passwordGroups = new Map<string, SecurityRisk[]>()

  for (const credential of payload.credentials) {
    if (credential.items.length === 0) {
      risks.push(riskOf(credential, null, 'incomplete'))
    }

    for (const item of credential.items) {
      const bankCard = isBankCard(credential)
      const password = item.password

      if (item.username === '' || password === '') {
        risks.push(riskOf(credential, item, 'incomplete'))
      }

      if (!bankCard && password !== '') {
        if (isWeakPassword(password)) {
          risks.push(riskOf(credential, item, 'weak-password'))
        }

        const updatedAt = parseTimestamp(item.updatedAt)
        if (updatedAt !== null && updatedAt <= now && now - updatedAt >= STALE_PASSWORD_MS) {
          risks.push(riskOf(credential, item, 'stale-password'))
        }

        const group = passwordGroups.get(password)
        const risk = riskOf(credential, item, 'reused-password')
        if (group) group.push(risk)
        else passwordGroups.set(password, [risk])
      }
    }
  }

  for (const group of passwordGroups.values()) {
    if (group.length >= 2) risks.push(...group)
  }

  const counts = emptyCounts()
  for (const risk of risks) counts[risk.kind] += 1

  return { risks, counts }
}
