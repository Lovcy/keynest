import { z } from 'zod'

export const copyKindSchema = z.enum(['username', 'password', 'card-number', 'pin'])

export const clipboardCopyInputSchema = z.object({
  value: z.string().min(1).max(8192),
  kind: copyKindSchema
})

export const openUrlInputSchema = z.object({
  url: z.string().min(1).max(2048)
})
