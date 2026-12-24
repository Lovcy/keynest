import type { IsoDateTime } from './common'

export const VAULT_SCHEMA_VERSION = 4

/** 回收站最多保留的凭据条数；满时删除返回失败，提示用户先清理。 */
export const TRASH_LIMIT = 5000

export type AutoLockMinutes = 5 | 15 | 30 | 0
export type ClipboardClearSeconds = 30 | 60 | 0
export type CredentialType = 'website' | 'email' | 'game' | 'software' | 'bank-card' | 'other'
export type ImageMime = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/svg+xml'

export interface VaultSettings {
  autoLockMinutes: AutoLockMinutes
  clipboardClearSeconds: ClipboardClearSeconds
}

export interface VaultMeta {
  id: string
  name: string
  createdAt: IsoDateTime
  updatedAt: IsoDateTime
  revision: number
  lastExportedAt: IsoDateTime | null
  settings: VaultSettings
}

export interface Category {
  id: string
  name: string
  builtin: boolean
  order: number
}

export interface Tag {
  id: string
  name: string
}

export interface ImageAsset {
  id: string
  mime: ImageMime
  size: number
  sha256: string
  data: string
  createdAt: IsoDateTime
}

/** 一条密码历史：被替换掉的旧密码与其替换时间。 */
export interface PasswordHistoryEntry {
  id: string
  value: string
  changedAt: IsoDateTime
}

export interface CredentialItem {
  id: string
  name: string
  username: string
  password: string
  notes: string
  isDefault: boolean
  createdAt: IsoDateTime
  updatedAt: IsoDateTime
  /** 最近 10 条旧密码，按替换时间倒序；银行卡 PIN 不记录。 */
  passwordHistory: PasswordHistoryEntry[]
}

export interface Credential {
  id: string
  name: string
  type: CredentialType
  url: string
  typeFields: Record<string, string>
  imageId: string | null
  categoryId: string | null
  tagIds: string[]
  notes: string
  favorite: boolean
  pinned: boolean
  items: CredentialItem[]
  createdAt: IsoDateTime
  updatedAt: IsoDateTime
  lastUsedAt: IsoDateTime | null
}

/** 回收站条目：被软删除的凭据与其删除时间。 */
export interface TrashEntry {
  id: string
  credential: Credential
  deletedAt: IsoDateTime
}

/** v0.2 修订：sites/accounts 已被 credentials/items 取代；v0.2.1 起 schemaVersion = 4（新增 passwordHistory 与 trash）。 */
export interface VaultPayload {
  schemaVersion: typeof VAULT_SCHEMA_VERSION
  vault: VaultMeta
  categories: Category[]
  tags: Tag[]
  images: Record<string, ImageAsset>
  credentials: Credential[]
  /** 回收站，按删除时间倒序；默认不自动清理。 */
  trash: TrashEntry[]
}
