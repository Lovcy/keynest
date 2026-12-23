import { CREDENTIAL_TYPES, getCredentialTypeLabel } from './credentials'
import type { Credential, CredentialType, VaultPayload } from './types/vault'

export const SEARCH_DEBOUNCE_MS = 120

export interface CredentialSearchItem {
  id: string
  name: string
  normalizedText: string
}

export interface CredentialSearchEntry {
  credentialId: string
  name: string
  normalizedName: string
  type: CredentialType
  categoryId: string | null
  tagIds: readonly string[]
  normalizedText: string
  items: readonly CredentialSearchItem[]
}

export interface CredentialSearchIndex {
  entries: readonly CredentialSearchEntry[]
}

export interface CredentialSearchFilters {
  query?: string
  type?: CredentialType | null
  categoryId?: string | null
  tagIds?: readonly string[]
}

export interface CredentialSearchMatch {
  credentialId: string
  score: number
  matchedItem: { id: string; name: string } | null
}

export interface CredentialFacetCounts {
  byType: Record<CredentialType, number>
  byCategory: Record<string, number>
  byTag: Record<string, number>
}

/** 统计全库固定数量：不受搜索词或其他筛选影响。 */
export function countCredentialFacets(credentials: readonly Credential[]): CredentialFacetCounts {
  const byType = Object.fromEntries(CREDENTIAL_TYPES.map((type) => [type, 0])) as Record<
    CredentialType,
    number
  >
  const byCategory: Record<string, number> = {}
  const byTag: Record<string, number> = {}

  for (const credential of credentials) {
    byType[credential.type] += 1
    if (credential.categoryId) {
      byCategory[credential.categoryId] = (byCategory[credential.categoryId] ?? 0) + 1
    }
    for (const tagId of credential.tagIds) {
      byTag[tagId] = (byTag[tagId] ?? 0) + 1
    }
  }

  return { byType, byCategory, byTag }
}

const SCORE_EXACT_NAME = 4
const SCORE_NAME_PREFIX = 3
const SCORE_NAME_KEYWORDS = 2
const SCORE_OTHER_FIELD = 1

export function normalizeSearchText(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase('zh-CN').replace(/\s+/g, ' ').trim()
}

function tokenizeQuery(query: string): string[] {
  const normalized = normalizeSearchText(query)
  return normalized === '' ? [] : normalized.split(' ')
}

function joinSearchText(values: readonly string[]): string {
  return normalizeSearchText(values.filter((value) => value !== '').join(' '))
}

function buildItemText(item: Credential['items'][number]): string {
  return joinSearchText([item.name, item.username, item.notes])
}

export function buildSearchIndex(payload: VaultPayload): CredentialSearchIndex {
  const categoryNames = new Map(payload.categories.map((category) => [category.id, category.name]))
  const tagNames = new Map(payload.tags.map((tag) => [tag.id, tag.name]))

  const entries = payload.credentials.map((credential) => {
    const categoryName = credential.categoryId
      ? (categoryNames.get(credential.categoryId) ?? '')
      : ''
    const tagNamesForCredential = credential.tagIds.map((tagId) => tagNames.get(tagId) ?? '')
    const normalizedName = normalizeSearchText(credential.name)

    return {
      credentialId: credential.id,
      name: credential.name,
      normalizedName,
      type: credential.type,
      categoryId: credential.categoryId,
      tagIds: credential.tagIds,
      normalizedText: joinSearchText([
        credential.name,
        getCredentialTypeLabel(credential.type),
        credential.url,
        credential.typeFields.platform ?? '',
        credential.typeFields.bankName ?? '',
        credential.notes,
        categoryName,
        ...tagNamesForCredential
      ]),
      items: credential.items.map((item) => ({
        id: item.id,
        name: item.name,
        normalizedText: buildItemText(item)
      }))
    }
  })

  return { entries }
}

function scoreEntry(
  entry: CredentialSearchEntry,
  tokens: readonly string[],
  queryText: string
): number {
  if (entry.normalizedName === queryText) return SCORE_EXACT_NAME
  if (entry.normalizedName.startsWith(queryText)) return SCORE_NAME_PREFIX
  if (tokens.every((token) => entry.normalizedName.includes(token))) {
    return SCORE_NAME_KEYWORDS
  }
  return SCORE_OTHER_FIELD
}

function findMatchedItem(
  entry: CredentialSearchEntry,
  tokens: readonly string[]
): { id: string; name: string } | null {
  for (const item of entry.items) {
    if (tokens.every((token) => item.normalizedText.includes(token))) {
      return { id: item.id, name: item.name }
    }
  }
  return null
}

export function searchCredentials(
  index: CredentialSearchIndex,
  filters: CredentialSearchFilters = {}
): CredentialSearchMatch[] {
  const tokens = tokenizeQuery(filters.query ?? '')
  const queryText = tokens.join(' ')
  const selectedTagIds = filters.tagIds ?? []
  const results: Array<{
    entry: CredentialSearchEntry
    score: number
    matchedItem: { id: string; name: string } | null
  }> = []

  for (const entry of index.entries) {
    if (filters.type && entry.type !== filters.type) continue
    if (filters.categoryId && entry.categoryId !== filters.categoryId) continue
    if (selectedTagIds.some((tagId) => !entry.tagIds.includes(tagId))) continue

    if (tokens.length > 0) {
      const searchableText = joinSearchText([
        entry.normalizedText,
        ...entry.items.map((item) => item.normalizedText)
      ])
      if (!tokens.every((token) => searchableText.includes(token))) continue
    }

    results.push({
      entry,
      score: tokens.length > 0 ? scoreEntry(entry, tokens, queryText) : 0,
      matchedItem: tokens.length > 0 ? findMatchedItem(entry, tokens) : null
    })
  }

  if (tokens.length > 0) {
    results.sort(
      (first, second) =>
        second.score - first.score ||
        first.entry.normalizedName.localeCompare(second.entry.normalizedName, 'zh-CN') ||
        first.entry.credentialId.localeCompare(second.entry.credentialId)
    )
  }

  return results.map(({ entry, score, matchedItem }) => ({
    credentialId: entry.credentialId,
    score,
    matchedItem
  }))
}

export function hasSearchCriteria(filters: CredentialSearchFilters): boolean {
  return (
    tokenizeQuery(filters.query ?? '').length > 0 ||
    Boolean(filters.type) ||
    Boolean(filters.categoryId) ||
    (filters.tagIds?.length ?? 0) > 0
  )
}
