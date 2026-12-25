/**
 * 浏览器保存的合并规划。
 *
 * 把扩展提交的一条账号映射为「新建凭据 / 并入既有凭据 / 重复」三种结果。
 * 只做纯计算：不落盘、不写日志、不持有密钥。renderer 拿到结果后走既有 store
 * 动作（addCredential / updateCredential）完成保存与落盘。
 */
import { credentialConflictKeyOf, normalizeAccountKey } from './merge'
import { isValidTaxonomyName, normalizeTaxonomyName, sanitizeTaxonomyName } from './taxonomy'
import type { SaveCredentialPayload } from './types/bridge'
import type { Credential, CredentialItem, VaultPayload } from './types/vault'
import { normalizeOptionalUrl } from './url'

export type BrowserSaveStatus = 'created' | 'merged' | 'duplicate'

export interface BrowserSavePlan {
  status: BrowserSaveStatus
  /** 目标凭据 id；duplicate 时是被判定重复的既有凭据。 */
  credentialId: string
  /** created / merged 时待写入的凭据内容；duplicate 时为 null。 */
  credential: Credential | null
  /** 需要复用或新建的标签名称（已规范化、去重、去空）。 */
  tagNames: string[]
}

export interface BrowserSaveDeps {
  newId: () => string
  now: () => string
}

/** 凭据名称判重键：NFKC、去首尾空白、忽略大小写。 */
export function normalizeCredentialNameKey(name: string): string {
  return name.normalize('NFKC').trim().toLocaleLowerCase('zh-CN')
}

/** 规范化标签名称：丢弃空名称与非法名称，按判重键去重，保留首次出现的写法。 */
export function normalizeSaveTagNames(names: readonly string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of names) {
    const name = sanitizeTaxonomyName(raw)
    if (!isValidTaxonomyName(name)) continue
    const key = normalizeTaxonomyName(name)
    if (seen.has(key)) continue
    seen.add(key)
    result.push(name)
  }
  return result
}

/**
 * 定位目标凭据：有站点键时按「类型 + 规范化站点键」查找；
 * 站点 URL 为空时按凭据名称查找。
 */
function findTarget(
  payload: VaultPayload,
  type: SaveCredentialPayload['type'],
  url: string,
  name: string
): Credential | undefined {
  const siteKey = credentialConflictKeyOf(type, url)
  if (siteKey !== null) {
    return payload.credentials.find(
      (credential) => credentialConflictKeyOf(credential.type, credential.url) === siteKey
    )
  }
  const nameKey = normalizeCredentialNameKey(name)
  return payload.credentials.find(
    (credential) => normalizeCredentialNameKey(credential.name) === nameKey
  )
}

/** 新账号项：用户名与密码按原始字符串保存，默认成为该凭据的默认账号项。 */
function createItem(input: SaveCredentialPayload, now: string, id: string): CredentialItem {
  return {
    id,
    name: '',
    username: input.username,
    password: input.password,
    notes: '',
    isDefault: true,
    createdAt: now,
    updatedAt: now,
    passwordHistory: []
  }
}

/**
 * 规划一次浏览器保存。
 *
 * URL 非法时退化为「按名称判定」——正常路径下 schema 已拒绝非法 URL，
 * 这里的回退只用于防御直接调用。
 */
export function planBrowserSave(
  payload: VaultPayload,
  input: SaveCredentialPayload,
  deps: BrowserSaveDeps
): BrowserSavePlan {
  const tagNames = normalizeSaveTagNames(input.tagNames)
  const url = normalizeOptionalUrl(input.url) ?? input.url.trim()
  const target = findTarget(payload, input.type, url, input.name)
  const accountKey = normalizeAccountKey({ username: input.username, name: input.name })

  if (target === undefined) {
    const now = deps.now()
    const credential: Credential = {
      id: deps.newId(),
      name: input.name.trim(),
      type: input.type,
      url,
      typeFields: {},
      imageId: null,
      categoryId: null,
      tagIds: [],
      notes: '',
      favorite: false,
      pinned: false,
      items: [createItem(input, now, deps.newId())],
      createdAt: now,
      updatedAt: now,
      lastUsedAt: null
    }
    return { status: 'created', credentialId: credential.id, credential, tagNames }
  }

  if (target.items.some((item) => normalizeAccountKey(item) === accountKey)) {
    return { status: 'duplicate', credentialId: target.id, credential: null, tagNames }
  }

  const now = deps.now()
  return {
    status: 'merged',
    credentialId: target.id,
    credential: {
      ...target,
      items: [...target.items, createItem(input, now, deps.newId())],
      updatedAt: now
    },
    tagNames
  }
}
