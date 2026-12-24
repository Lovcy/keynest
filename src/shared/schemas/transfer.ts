import { z } from 'zod'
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
  path: z.string().min(1).max(4096)
})

export const changePasswordInputSchema = z.object({
  oldPassword: z.string().min(1),
  newPassword: z.string().min(8)
})
