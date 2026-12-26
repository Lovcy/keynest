import { z } from 'zod'
import { RECENT_VAULTS_LIMIT } from '../constants'

export const THEME_MODES = ['light', 'system'] as const

export const themeModeSchema = z.enum(THEME_MODES)
export const settingsVaultPathSchema = z.string().min(1).max(4096)

export const windowBoundsSchema = z
  .object({
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    x: z.number().int().optional(),
    y: z.number().int().optional()
  })
  .strict()

export const recentVaultsSchema = z.array(settingsVaultPathSchema).max(RECENT_VAULTS_LIMIT)

/** settings.json 的完整结构；仅包含非敏感应用设置。 */
export const appSettingsSchema = z
  .object({
    theme: themeModeSchema,
    openLastVaultOnStart: z.boolean(),
    lastVaultPath: settingsVaultPathSchema.nullable(),
    recentVaults: recentVaultsSchema,
    windowBounds: windowBoundsSchema.optional(),
    backupReminderEnabled: z.boolean(),
    autoBackupEnabled: z.boolean()
  })
  .strict()

/** 逐字段校验用：单个字段损坏时只回退该字段的默认值。 */
export const appSettingsFieldSchemas = {
  theme: themeModeSchema,
  openLastVaultOnStart: z.boolean(),
  lastVaultPath: settingsVaultPathSchema.nullable(),
  recentVaults: recentVaultsSchema,
  windowBounds: windowBoundsSchema.optional(),
  backupReminderEnabled: z.boolean(),
  autoBackupEnabled: z.boolean()
} as const

/** 渲染进程可编辑字段；最近密码库与窗口尺寸只能由主进程维护。 */
export const settingsPatchSchema = z
  .object({
    theme: themeModeSchema.optional(),
    openLastVaultOnStart: z.boolean().optional(),
    backupReminderEnabled: z.boolean().optional(),
    autoBackupEnabled: z.boolean().optional()
  })
  .strict()

export type SettingsPatch = z.infer<typeof settingsPatchSchema>

export const forgetRecentVaultInputSchema = z
  .object({
    path: settingsVaultPathSchema
  })
  .strict()
