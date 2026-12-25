import { normalizeTaxonomyName } from './taxonomy'
import {
  PASSWORD_HISTORY_LIMIT,
  appendPasswordHistory,
  shouldRecordPasswordHistory
} from './password-history'
import type {
  Category,
  Credential,
  CredentialItem,
  CredentialType,
  ImageAsset,
  Tag,
  VaultPayload
} from './types/vault'
import { VAULT_SCHEMA_VERSION } from './types/vault'
import { canonicalUrlKey, getUrlHost } from './url'

/** 账号冲突键：优先规范化用户名，为空时退化为账号项名称。 */
export function normalizeAccountKey(item: { username: string; name: string }): string {
  const source = item.username !== '' ? item.username : item.name
  return source.normalize('NFKC').trim().toLocaleLowerCase('zh-CN')
}

export { canonicalUrlKey }

export interface ImportStats {
  credentials: number
  items: number
  images: number
}

export function countImportStats(payload: VaultPayload): ImportStats {
  return {
    credentials: payload.credentials.length,
    items: payload.credentials.reduce((total, credential) => total + credential.items.length, 0),
    images: Object.keys(payload.images).length
  }
}

export type ConflictResolution = 'keep-current' | 'use-import' | 'keep-both'

export interface ImportAccountConflict {
  key: string
  name: string
  maskedUsername: string
}

export interface ImportSiteConflict {
  key: string
  currentName: string
  incomingName: string
  host: string
  currentAccountCount: number
  incomingAccountCount: number
  updatedAt: string
  accountConflicts: ImportAccountConflict[]
}

export interface ImportConflictReport {
  sites: ImportSiteConflict[]
}

export interface MergePlan {
  strategy: 'overwrite' | 'merge'
  siteResolutions: Record<string, ConflictResolution>
  accountResolutions: Record<string, ConflictResolution>
}

export interface ImportApplyStats {
  addedCredentials: number
  updatedCredentials: number
  skippedCredentials: number
  addedItems: number
  addedImages: number
}

export interface MergeResult {
  payload: VaultPayload
  stats: ImportApplyStats
}

/** 凭据冲突键：类型 + 规范化站点键；URL 为空时返回 null。 */
export function credentialConflictKeyOf(type: CredentialType, url: string): string | null {
  const urlKey = canonicalUrlKey(url)
  return urlKey === null ? null : `${type}:${urlKey}`
}

export function credentialConflictKey(credential: Credential): string | null {
  return credentialConflictKeyOf(credential.type, credential.url)
}

function accountResolutionKey(siteKey: string, item: CredentialItem): string {
  return `${siteKey}|${normalizeAccountKey(item)}`
}

export function maskUsername(username: string): string {
  if (username === '') return ''
  const at = username.indexOf('@')
  if (at > 0) return `${username.slice(0, 1)}***${username.slice(at)}`
  if (username.length <= 2) return '*'.repeat(username.length)
  return `${username.slice(0, 2)}***`
}

export function detectImportConflicts(
  current: VaultPayload,
  incoming: VaultPayload
): ImportConflictReport {
  const currentByKey = new Map<string, Credential>()
  for (const credential of current.credentials) {
    const key = credentialConflictKey(credential)
    if (key && !currentByKey.has(key)) currentByKey.set(key, credential)
  }

  const sites: ImportSiteConflict[] = []
  for (const credential of incoming.credentials) {
    const key = credentialConflictKey(credential)
    if (!key) continue
    const existing = currentByKey.get(key)
    if (!existing) continue

    const currentAccountKeys = new Set(existing.items.map(normalizeAccountKey))
    const accountConflicts = credential.items
      .filter((item) => currentAccountKeys.has(normalizeAccountKey(item)))
      .map((item) => ({
        key: accountResolutionKey(key, item),
        name: item.name,
        maskedUsername: maskUsername(item.username)
      }))

    sites.push({
      key,
      currentName: existing.name,
      incomingName: credential.name,
      host: getUrlHost(existing.url),
      currentAccountCount: existing.items.length,
      incomingAccountCount: credential.items.length,
      updatedAt: existing.updatedAt,
      accountConflicts
    })
  }

  return { sites }
}

export function applyOverwrite(
  current: VaultPayload,
  incoming: VaultPayload,
  options: { keepCurrentName: boolean }
): VaultPayload {
  const now = new Date().toISOString()
  const lastExportedAt = laterTimestamp(current.vault.lastExportedAt, incoming.vault.lastExportedAt)
  return {
    schemaVersion: VAULT_SCHEMA_VERSION,
    vault: {
      ...current.vault,
      name: options.keepCurrentName ? current.vault.name : incoming.vault.name,
      updatedAt: now,
      revision: current.vault.revision + 1,
      lastExportedAt
    },
    categories: incoming.categories,
    tags: incoming.tags,
    images: incoming.images,
    credentials: incoming.credentials,
    // 回收站不随导入扩散：覆盖导入保留当前密码库的回收站。
    trash: current.trash
  }
}

export function mergePayload(
  current: VaultPayload,
  incoming: VaultPayload,
  plan: MergePlan,
  newId: () => string
): MergeResult {
  const now = new Date().toISOString()
  const stats: ImportApplyStats = {
    addedCredentials: 0,
    updatedCredentials: 0,
    skippedCredentials: 0,
    addedItems: 0,
    addedImages: 0
  }

  const { categories, categoryMap } = mergeCategories(
    current.categories,
    incoming.categories,
    newId
  )
  const { tags, tagMap } = mergeTags(current.tags, incoming.tags, newId)
  const { images, addedImages } = mergeImages(current.images, incoming.images)
  stats.addedImages = addedImages

  const credentials = [...current.credentials]
  const currentByKey = new Map<string, number>()
  for (let index = 0; index < credentials.length; index += 1) {
    const key = credentialConflictKey(credentials[index])
    if (key && !currentByKey.has(key)) currentByKey.set(key, index)
  }
  const usedNames = new Set(credentials.map((credential) => credential.name))

  for (const incomingCredential of incoming.credentials) {
    const key = credentialConflictKey(incomingCredential)
    const existingIndex = key === null ? undefined : currentByKey.get(key)
    const remap = (credential: Credential, id: string): Credential => ({
      ...credential,
      id,
      imageId: credential.imageId,
      categoryId: credential.categoryId ? (categoryMap.get(credential.categoryId) ?? null) : null,
      tagIds: credential.tagIds
        .map((tagId) => tagMap.get(tagId))
        .filter((tagId): tagId is string => Boolean(tagId)),
      items: credential.items.map((item) => ({ ...item, id: newId() }))
    })

    if (existingIndex === undefined) {
      const added = remap(incomingCredential, newId())
      credentials.push(added)
      usedNames.add(added.name)
      stats.addedCredentials += 1
      stats.addedItems += added.items.length
      continue
    }

    const resolution = key ? (plan.siteResolutions[key] ?? 'keep-current') : 'keep-current'
    if (resolution === 'keep-current') {
      stats.skippedCredentials += 1
      continue
    }

    const existing = credentials[existingIndex]
    if (resolution === 'keep-both') {
      const added = remap(incomingCredential, newId())
      added.name = uniqueImportedName(incomingCredential.name, usedNames)
      credentials.push(added)
      usedNames.add(added.name)
      stats.addedCredentials += 1
      stats.addedItems += added.items.length
      continue
    }

    const merged = mergeCredential(
      existing,
      incomingCredential,
      key ?? '',
      plan,
      newId,
      now,
      stats,
      categoryMap,
      tagMap
    )
    credentials[existingIndex] = merged
    stats.updatedCredentials += 1
  }

  return {
    payload: {
      schemaVersion: VAULT_SCHEMA_VERSION,
      vault: {
        ...current.vault,
        updatedAt: now,
        revision: current.vault.revision + 1,
        lastExportedAt: laterTimestamp(current.vault.lastExportedAt, incoming.vault.lastExportedAt)
      },
      categories,
      tags,
      images,
      credentials,
      // 回收站不随导入扩散：合并导入保留当前密码库的回收站。
      trash: current.trash
    },
    stats
  }
}

function mergeCredential(
  existing: Credential,
  incoming: Credential,
  siteKey: string,
  plan: MergePlan,
  newId: () => string,
  now: string,
  stats: ImportApplyStats,
  categoryMap: Map<string, string>,
  tagMap: Map<string, string>
): Credential {
  const items = [...existing.items]
  const usedNames = new Set(items.map((item) => item.name))
  const currentDefaultId = existing.items.find((item) => item.isDefault)?.id ?? null

  for (const incomingItem of incoming.items) {
    const resolution =
      plan.accountResolutions[accountResolutionKey(siteKey, incomingItem)] ?? 'keep-current'
    const existingItemIndex = items.findIndex(
      (item) => normalizeAccountKey(item) === normalizeAccountKey(incomingItem)
    )

    if (existingItemIndex === -1) {
      const added = {
        ...incomingItem,
        id: newId(),
        passwordHistory: incomingItem.passwordHistory.slice(0, PASSWORD_HISTORY_LIMIT)
      }
      added.name = uniqueImportedName(added.name, usedNames)
      items.push(added)
      usedNames.add(added.name)
      stats.addedItems += 1
      continue
    }

    if (resolution === 'keep-current') continue

    if (resolution === 'use-import') {
      const current = items[existingItemIndex]
      const passwordHistory = shouldRecordPasswordHistory(
        current.password,
        incomingItem.password,
        existing.type === 'bank-card'
      )
        ? appendPasswordHistory(current.passwordHistory, current.password, now, newId)
        : current.passwordHistory
      items[existingItemIndex] = {
        ...current,
        username: incomingItem.username,
        password: incomingItem.password,
        notes: incomingItem.notes,
        isDefault: incomingItem.isDefault,
        passwordHistory,
        updatedAt: now
      }
      continue
    }

    const added = {
      ...incomingItem,
      id: newId(),
      passwordHistory: incomingItem.passwordHistory.slice(0, PASSWORD_HISTORY_LIMIT)
    }
    added.name = uniqueImportedName(added.name, usedNames)
    items.push(added)
    usedNames.add(added.name)
    stats.addedItems += 1
  }

  const preferredDefaultId = currentDefaultId ?? items.find((item) => item.isDefault)?.id ?? null
  const normalizedItems = items.map((item) => ({
    ...item,
    isDefault: item.id === preferredDefaultId
  }))

  return {
    ...existing,
    name: incoming.name,
    url: incoming.url,
    typeFields: incoming.typeFields,
    imageId: incoming.imageId,
    categoryId: incoming.categoryId ? (categoryMap.get(incoming.categoryId) ?? null) : null,
    tagIds: incoming.tagIds
      .map((tagId) => tagMap.get(tagId))
      .filter((tagId): tagId is string => Boolean(tagId)),
    notes: incoming.notes,
    favorite: incoming.favorite,
    pinned: incoming.pinned,
    items: normalizedItems,
    updatedAt: now
  }
}

function mergeCategories(
  current: Category[],
  incoming: Category[],
  newId: () => string
): { categories: Category[]; categoryMap: Map<string, string> } {
  const categories = [...current]
  const categoryMap = new Map<string, string>()
  for (const category of incoming) {
    const existing = categories.find(
      (entry) => normalizeTaxonomyName(entry.name) === normalizeTaxonomyName(category.name)
    )
    if (existing) {
      categoryMap.set(category.id, existing.id)
      continue
    }
    const added = { ...category, id: newId() }
    categories.push(added)
    categoryMap.set(category.id, added.id)
  }
  return { categories, categoryMap }
}

function mergeTags(
  current: Tag[],
  incoming: Tag[],
  newId: () => string
): { tags: Tag[]; tagMap: Map<string, string> } {
  const tags = [...current]
  const tagMap = new Map<string, string>()
  for (const tag of incoming) {
    const existing = tags.find(
      (entry) => normalizeTaxonomyName(entry.name) === normalizeTaxonomyName(tag.name)
    )
    if (existing) {
      tagMap.set(tag.id, existing.id)
      continue
    }
    const added = { ...tag, id: newId() }
    tags.push(added)
    tagMap.set(tag.id, added.id)
  }
  return { tags, tagMap }
}

function mergeImages(
  current: Record<string, ImageAsset>,
  incoming: Record<string, ImageAsset>
): { images: Record<string, ImageAsset>; addedImages: number } {
  const images = { ...current }
  let addedImages = 0
  for (const [id, image] of Object.entries(incoming)) {
    if (!images[id]) {
      images[id] = image
      addedImages += 1
    }
  }
  return { images, addedImages }
}

function uniqueImportedName(base: string, usedNames: Set<string>): string {
  if (!usedNames.has(base)) return base
  let candidate = `${base}（导入）`
  let index = 2
  while (usedNames.has(candidate)) {
    candidate = `${base}（导入 ${index}）`
    index += 1
  }
  return candidate
}

function laterTimestamp(first: string | null, second: string | null): string | null {
  if (first === null) return second
  if (second === null) return first
  return first >= second ? first : second
}
