import { z } from 'zod'
import { RECENT_VAULTS_LIMIT, VAULT_LIBRARY_LIMIT } from '../constants'
import { vaultNameSchema } from './vault'

export const THEME_MODES = ['light', 'dark', 'system'] as const

export const themeModeSchema = z.enum(THEME_MODES)
export const CREDENTIAL_VIEW_MODES = ['grid', 'list'] as const
export const homeViewModeSchema = z.enum(CREDENTIAL_VIEW_MODES)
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

const timestampSchema = z.string().min(1)

/**
 * 密码库清单条目：只含非敏感元数据。
 * 别名沿用密码库名称规则（去首尾空白、1–64 字符），允许与其他库重名。
 */
export const vaultLibraryEntrySchema = z
  .object({
    path: settingsVaultPathSchema,
    alias: vaultNameSchema.nullable(),
    addedAt: timestampSchema,
    lastOpenedAt: timestampSchema.nullable()
  })
  .strict()

export const vaultLibrarySchema = z.array(vaultLibraryEntrySchema).max(VAULT_LIBRARY_LIMIT)

/** settings.json 的完整结构；仅包含非敏感应用设置。 */
export const appSettingsSchema = z
  .object({
    theme: themeModeSchema,
    homeViewMode: homeViewModeSchema,
    openLastVaultOnStart: z.boolean(),
    lastVaultPath: settingsVaultPathSchema.nullable(),
    recentVaults: recentVaultsSchema,
    vaultLibrary: vaultLibrarySchema,
    windowBounds: windowBoundsSchema.optional(),
    backupReminderEnabled: z.boolean(),
    autoBackupEnabled: z.boolean(),
    closeToTray: z.boolean()
  })
  .strict()

/** 逐字段校验用：单个字段损坏时只回退该字段的默认值。 */
export const appSettingsFieldSchemas = {
  theme: themeModeSchema,
  homeViewMode: homeViewModeSchema,
  openLastVaultOnStart: z.boolean(),
  lastVaultPath: settingsVaultPathSchema.nullable(),
  recentVaults: recentVaultsSchema,
  vaultLibrary: vaultLibrarySchema,
  windowBounds: windowBoundsSchema.optional(),
  backupReminderEnabled: z.boolean(),
  autoBackupEnabled: z.boolean(),
  closeToTray: z.boolean()
} as const

/** 渲染进程可编辑字段；最近密码库与窗口尺寸只能由主进程维护。 */
export const settingsPatchSchema = z
  .object({
    theme: themeModeSchema.optional(),
    homeViewMode: homeViewModeSchema.optional(),
    openLastVaultOnStart: z.boolean().optional(),
    backupReminderEnabled: z.boolean().optional(),
    autoBackupEnabled: z.boolean().optional(),
    closeToTray: z.boolean().optional()
  })
  .strict()

export type SettingsPatch = z.infer<typeof settingsPatchSchema>

export const forgetRecentVaultInputSchema = z
  .object({
    path: settingsVaultPathSchema
  })
  .strict()

/** 把已授权的 `.vault` 路径登记进密码库清单。 */
export const libraryAddInputSchema = z
  .object({
    path: settingsVaultPathSchema,
    alias: vaultNameSchema.optional()
  })
  .strict()

export const libraryRemoveInputSchema = z
  .object({
    path: settingsVaultPathSchema
  })
  .strict()

export const libraryRenameInputSchema = z
  .object({
    path: settingsVaultPathSchema,
    alias: vaultNameSchema
  })
  .strict()

/** 定位已知密码库文件；路径必须命中清单、最近列表或当前会话。 */
export const libraryRevealPathInputSchema = z
  .object({
    path: settingsVaultPathSchema
  })
  .strict()
