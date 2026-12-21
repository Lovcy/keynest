import type { IsoDateTime } from './common'

export const VAULT_SCHEMA_VERSION = 2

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

export interface CredentialItem {
  id: string
  name: string
  username: string
  password: string
  notes: string
  isDefault: boolean
  createdAt: IsoDateTime
  updatedAt: IsoDateTime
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

/** v0.2 修订：sites/accounts 已被 credentials/items 取代，schemaVersion = 2。 */
export interface VaultPayload {
  schemaVersion: typeof VAULT_SCHEMA_VERSION
  vault: VaultMeta
  categories: Category[]
  tags: Tag[]
  images: Record<string, ImageAsset>
  credentials: Credential[]
}
