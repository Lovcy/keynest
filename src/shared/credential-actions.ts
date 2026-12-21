import type { CopyKind } from './types/ipc'
import type { Credential, CredentialItem } from './types/vault'
import { normalizeOptionalUrl } from './url'

export interface CopyField {
  kind: CopyKind
  value: string
  label: string
}

/** 只有通过 HTTP/HTTPS 规范化的网址才允许打开；空值与非法值返回 null。 */
export function getOpenableUrl(credential: Credential): string | null {
  const normalized = normalizeOptionalUrl(credential.url)
  return normalized === '' ? null : normalized
}

function getUsernameLabel(credential: Credential): string {
  return credential.type === 'email' ? '邮箱地址' : '账号'
}

function getItemCopyFields(credential: Credential, item: CredentialItem | null): CopyField[] {
  if (!item) return []

  if (credential.type === 'bank-card') {
    return item.password === '' ? [] : [{ kind: 'pin', value: item.password, label: 'PIN' }]
  }

  const fields: CopyField[] = []
  if (item.username !== '') {
    fields.push({ kind: 'username', value: item.username, label: getUsernameLabel(credential) })
  }
  if (item.password !== '') {
    fields.push({ kind: 'password', value: item.password, label: '密码' })
  }
  return fields
}

/** 详情可复制的字段；银行卡的完整卡号只在此处出现。 */
export function getCopyFields(credential: Credential, item: CredentialItem | null): CopyField[] {
  if (credential.type !== 'bank-card') return getItemCopyFields(credential, item)

  const cardNumber = credential.typeFields.cardNumber ?? ''
  const fields: CopyField[] = []
  if (cardNumber !== '') {
    fields.push({ kind: 'card-number', value: cardNumber, label: '卡号' })
  }
  return [...fields, ...getItemCopyFields(credential, item)]
}

/** 首页卡片只提供非卡号字段，完整卡号仍只在详情复制。 */
export function getCopyFieldsForCard(
  credential: Credential,
  item: CredentialItem | null
): CopyField[] {
  return getCopyFields(credential, item).filter((field) => field.kind !== 'card-number')
}

export function canQuickLogin(credential: Credential, item: CredentialItem | null): boolean {
  return getOpenableUrl(credential) !== null && item !== null && item.username !== ''
}
