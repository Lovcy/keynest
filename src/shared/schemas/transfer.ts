import { z } from 'zod'
import { IMPORT_SOURCE_VALUES } from '../import/source-rules'
import { vaultPayloadSchema } from './vault'

export const exportVaultInputSchema = z.object({
  payload: vaultPayloadSchema,
  targetPath: z.string().min(1).max(4096),
  exportPassword: z.string().min(8),
  passwordMode: z.enum(['master', 'custom'])
})

export const decryptImportInputSchema = z.object({
  path: z.string().min(1).max(4096),
  password: z.string().min(1)
})

export const parseExternalImportInputSchema = z.object({
  path: z.string().min(1).max(4096),
  source: z.enum(IMPORT_SOURCE_VALUES).optional()
})

export const changePasswordInputSchema = z.object({
  oldPassword: z.string().min(1),
  newPassword: z.string().min(8)
})
