import { z } from 'zod'
import { PASSWORD_HISTORY_LIMIT } from '../password-history'
import { TRASH_LIMIT } from '../types/vault'

export const autoLockMinutesSchema = z.union([
  z.literal(5),
  z.literal(15),
  z.literal(30),
  z.literal(0)
])

export const clipboardClearSecondsSchema = z.union([z.literal(30), z.literal(60), z.literal(0)])

export const vaultNameSchema = z.string().trim().min(1).max(64)
export const masterPasswordSchema = z.string().min(8)

const timestampSchema = z.string().min(1)
const uuidSchema = z.string().uuid()
const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/)

export const vaultSettingsSchema = z.object({
  autoLockMinutes: autoLockMinutesSchema,
  clipboardClearSeconds: clipboardClearSecondsSchema
})

export const vaultMetaSchema = z.object({
  id: uuidSchema,
  name: vaultNameSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  revision: z.number().int().nonnegative(),
  lastExportedAt: timestampSchema.nullable(),
  settings: vaultSettingsSchema
})

export const categorySchema = z.object({
  id: uuidSchema,
  name: z.string().trim().min(1).max(32),
  builtin: z.boolean(),
  order: z.number().int().nonnegative()
})

export const tagSchema = z.object({
  id: uuidSchema,
  name: z.string().trim().min(1).max(32)
})

export const imageAssetSchema = z.object({
  id: sha256Schema,
  mime: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
  size: z.number().int().nonnegative(),
  sha256: sha256Schema,
  data: z.string(),
  createdAt: timestampSchema
})

export const passwordHistoryEntrySchema = z.object({
  id: uuidSchema,
  value: z.string().max(1024),
  changedAt: timestampSchema
})

export const credentialItemSchema = z.object({
  id: uuidSchema,
  name: z.string().max(64),
  username: z.string().max(256),
  password: z.string().max(1024),
  notes: z.string().max(5000),
  isDefault: z.boolean(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  passwordHistory: z.array(passwordHistoryEntrySchema).max(PASSWORD_HISTORY_LIMIT)
})

export const credentialTypeSchema = z.enum([
  'website',
  'email',
  'game',
  'software',
  'bank-card',
  'other'
])

export const credentialSchema = z.object({
  id: uuidSchema,
  name: z.string().trim().min(1).max(100),
  type: credentialTypeSchema,
  url: z.string().max(2048),
  typeFields: z.record(z.string()),
  imageId: sha256Schema.nullable(),
  categoryId: uuidSchema.nullable(),
  tagIds: z.array(uuidSchema).max(20),
  notes: z.string().max(10000),
  favorite: z.boolean(),
  pinned: z.boolean(),
  items: z.array(credentialItemSchema).max(200),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  lastUsedAt: timestampSchema.nullable()
})

export const trashEntrySchema = z.object({
  id: uuidSchema,
  credential: credentialSchema,
  deletedAt: timestampSchema
})

export const vaultPayloadSchema = z.object({
  schemaVersion: z.literal(4),
  vault: vaultMetaSchema,
  categories: z.array(categorySchema),
  tags: z.array(tagSchema),
  images: z.record(imageAssetSchema),
  credentials: z.array(credentialSchema).max(5000),
  trash: z.array(trashEntrySchema).max(TRASH_LIMIT)
})

export const createVaultInputSchema = z.object({
  path: z.string().min(1).max(4096),
  name: vaultNameSchema,
  password: masterPasswordSchema,
  autoLockMinutes: autoLockMinutesSchema
})

export const openVaultInputSchema = z.object({
  path: z.string().min(1).max(4096)
})

export const unlockInputSchema = z.object({
  password: z.string().min(1)
})

export const saveVaultInputSchema = z.object({
  payload: vaultPayloadSchema
})

export const lockInputSchema = z.object({
  reason: z.string().max(100).optional()
})

export const pickNewVaultPathInputSchema = z.object({
  defaultName: z.string().max(64)
})

export type CreateVaultInputParsed = z.infer<typeof createVaultInputSchema>
export type OpenVaultInputParsed = z.infer<typeof openVaultInputSchema>
export type UnlockInputParsed = z.infer<typeof unlockInputSchema>
export type VaultPayloadParsed = z.infer<typeof vaultPayloadSchema>
