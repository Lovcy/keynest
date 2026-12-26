import type { Credential, CredentialItem, CredentialType } from './types/vault'
import { getUrlHost } from './url'

export const CREDENTIAL_TYPES = [
  'website',
  'email',
  'game',
  'software',
  'bank-card',
  'other'
] as const

export const CREDENTIAL_TYPE_LABELS: Record<CredentialType, string> = {
  website: '网站',
  email: '邮箱',
  game: '游戏',
  software: '软件',
  'bank-card': '银行卡',
  other: '其他'
}

export interface CredentialTypeFieldDefinition {
  key: string
  label: string
}

export const CREDENTIAL_TYPE_FIELDS: Record<
  CredentialType,
  readonly CredentialTypeFieldDefinition[]
> = {
  website: [],
  email: [],
  game: [{ key: 'platform', label: '平台' }],
  software: [],
  'bank-card': [
    { key: 'bankName', label: '银行名称' },
    { key: 'cardNumber', label: '卡号' },
    { key: 'holder', label: '持卡人' }
  ],
  other: []
}

const TYPE_FIELD_LABELS: Record<string, string> = Object.fromEntries(
  Object.values(CREDENTIAL_TYPE_FIELDS)
    .flat()
    .map((field) => [field.key, field.label])
)

export function getCredentialTypeLabel(type: CredentialType): string {
  return CREDENTIAL_TYPE_LABELS[type]
}

export function getAllowedTypeFieldKeys(type: CredentialType): readonly string[] {
  return CREDENTIAL_TYPE_FIELDS[type].map((field) => field.key)
}

export function pruneTypeFields(
  type: CredentialType,
  fields: Record<string, string>
): Record<string, string> {
  const allowed = new Set(getAllowedTypeFieldKeys(type))
  return Object.fromEntries(
    Object.entries(fields).filter(([key, value]) => allowed.has(key) && value !== '')
  )
}

export interface DiscardedTypeField {
  key: string
  label: string
  value: string
}

export function getDiscardedTypeFields(
  nextType: CredentialType,
  fields: Record<string, string>
): DiscardedTypeField[] {
  const allowed = new Set(getAllowedTypeFieldKeys(nextType))
  return Object.entries(fields)
    .filter(([key, value]) => value !== '' && !allowed.has(key))
    .map(([key, value]) => ({
      key,
      label: TYPE_FIELD_LABELS[key] ?? key,
      value
    }))
}

/** 多个默认项时以最后选择者为准；删除默认项时不自动递补。 */
export function normalizeDefaultItems(items: CredentialItem[]): CredentialItem[] {
  const lastDefaultIndex = items.reduce((last, item, index) => (item.isDefault ? index : last), -1)
  return items.map((item, index) => ({
    ...item,
    isDefault: index === lastDefaultIndex
  }))
}

export function resolveSelectedItem(
  items: CredentialItem[],
  selectedId: string | null
): CredentialItem | null {
  if (selectedId) {
    const selected = items.find((item) => item.id === selectedId)
    if (selected) return selected
  }
  const defaultItem = items.find((item) => item.isDefault)
  if (defaultItem) return defaultItem
  return items.length === 1 ? items[0] : null
}

export function getItemDisplayName(item: CredentialItem, index: number): string {
  const name = item.name.trim()
  return name === '' ? `账号 ${index + 1}` : name
}

export function getCardLastFour(cardNumber: string): string {
  const digits = cardNumber.replace(/\s+/g, '')
  return digits.length >= 4 ? digits.slice(-4) : ''
}

export function getMaskedCardNumber(cardNumber: string): string {
  const lastFour = getCardLastFour(cardNumber)
  return lastFour === '' ? '卡号已设置' : `•••• ${lastFour}`
}

/** 只返回可用于卡片摘要的非敏感信息；没有可展示的摘要时返回空字符串。 */
export function getCredentialSummary(credential: Credential): string {
  const host = getUrlHost(credential.url)
  if (host !== '') return host

  if (credential.type === 'bank-card') {
    return (
      credential.typeFields.bankName?.trim() ||
      getMaskedCardNumber(credential.typeFields.cardNumber ?? '')
    )
  }
  if (credential.type === 'game') {
    const platform = credential.typeFields.platform?.trim()
    if (platform) return platform
  }
  // 类型已由卡片上的类型标签展示，没有网址时摘要不再重复类型名。
  return ''
}

export function compareCredentialsForHome(first: Credential, second: Credential): number {
  if (first.pinned !== second.pinned) return first.pinned ? -1 : 1
  const byCreated = second.createdAt.localeCompare(first.createdAt)
  if (byCreated !== 0) return byCreated
  const byUpdated = second.updatedAt.localeCompare(first.updatedAt)
  if (byUpdated !== 0) return byUpdated
  return first.id.localeCompare(second.id)
}

export function sortCredentialsForHome(credentials: readonly Credential[]): Credential[] {
  return [...credentials].sort(compareCredentialsForHome)
}

export function getFavoriteCredentials(credentials: readonly Credential[]): Credential[] {
  return sortCredentialsForHome(credentials.filter((credential) => credential.favorite))
}
