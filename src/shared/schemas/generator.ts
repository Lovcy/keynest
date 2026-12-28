import { z } from 'zod'
import { PASSWORD_GENERATOR_MAX_LENGTH, PASSWORD_GENERATOR_MIN_LENGTH } from '../password-generator'

/**
 * 密码生成选项。
 * 字符集是否至少保留一个由 `generatePassword` 判定，这里只做形状与长度范围校验。
 */
export const passwordGeneratorOptionsSchema = z.object({
  length: z.number().int().min(PASSWORD_GENERATOR_MIN_LENGTH).max(PASSWORD_GENERATOR_MAX_LENGTH),
  lowercase: z.boolean(),
  uppercase: z.boolean(),
  digits: z.boolean(),
  symbols: z.boolean(),
  excludeAmbiguous: z.boolean()
})

export type PasswordGeneratorOptionsParsed = z.infer<typeof passwordGeneratorOptionsSchema>
