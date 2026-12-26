import { describe, expect, it } from 'vitest'
import {
  appSettingsSchema,
  forgetRecentVaultInputSchema,
  settingsPatchSchema
} from '@shared/schemas/settings'

const VALID_SETTINGS = {
  theme: 'system' as const,
  openLastVaultOnStart: false,
  lastVaultPath: 'C:/vaults/mine.vault',
  recentVaults: ['C:/vaults/mine.vault'],
  backupReminderEnabled: true,
  autoBackupEnabled: true
}

describe('appSettingsSchema', () => {
  it('接受完整合法设置', () => {
    const result = appSettingsSchema.safeParse({
      ...VALID_SETTINGS,
      windowBounds: { width: 1280, height: 800, x: 10, y: 20 }
    })
    expect(result.success).toBe(true)
  })

  it('拒绝未知字段与非法主题', () => {
    expect(appSettingsSchema.safeParse({ ...VALID_SETTINGS, unexpected: true }).success).toBe(false)
    expect(appSettingsSchema.safeParse({ ...VALID_SETTINGS, theme: 'dark' }).success).toBe(false)
  })

  it('拒绝超过 5 条的最近密码库', () => {
    const recentVaults = Array.from({ length: 6 }, (_, index) => `C:/vaults/${index}.vault`)
    expect(appSettingsSchema.safeParse({ ...VALID_SETTINGS, recentVaults }).success).toBe(false)
  })

  it('结构不含凭据或密钥字段', () => {
    const parsed = appSettingsSchema.parse(VALID_SETTINGS)
    expect(Object.keys(parsed).sort()).toEqual([
      'autoBackupEnabled',
      'backupReminderEnabled',
      'lastVaultPath',
      'openLastVaultOnStart',
      'recentVaults',
      'theme'
    ])
  })
})

describe('settingsPatchSchema', () => {
  it('接受空补丁与单个可编辑字段', () => {
    expect(settingsPatchSchema.safeParse({}).success).toBe(true)
    expect(settingsPatchSchema.safeParse({ theme: 'light' }).success).toBe(true)
    expect(settingsPatchSchema.safeParse({ backupReminderEnabled: false }).success).toBe(true)
    expect(settingsPatchSchema.safeParse({ autoBackupEnabled: false }).success).toBe(true)
    expect(settingsPatchSchema.safeParse({ openLastVaultOnStart: true }).success).toBe(true)
  })

  it('拒绝渲染进程直接修改最近密码库或未知字段', () => {
    expect(settingsPatchSchema.safeParse({ recentVaults: ['C:/x.vault'] }).success).toBe(false)
    expect(settingsPatchSchema.safeParse({ lastVaultPath: 'C:/x.vault' }).success).toBe(false)
    expect(settingsPatchSchema.safeParse({ theme: 'dark' }).success).toBe(false)
  })
})

describe('forgetRecentVaultInputSchema', () => {
  it('只接受非空路径', () => {
    expect(forgetRecentVaultInputSchema.safeParse({ path: 'C:/vaults/a.vault' }).success).toBe(true)
    expect(forgetRecentVaultInputSchema.safeParse({ path: '' }).success).toBe(false)
    expect(
      forgetRecentVaultInputSchema.safeParse({ path: 'C:/a.vault', extra: true }).success
    ).toBe(false)
  })
})
