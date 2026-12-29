import { describe, expect, it } from 'vitest'
import {
  appSettingsSchema,
  forgetRecentVaultInputSchema,
  libraryAddInputSchema,
  libraryRemoveInputSchema,
  libraryRenameInputSchema,
  settingsPatchSchema,
  vaultLibraryEntrySchema
} from '@shared/schemas/settings'

const VALID_SETTINGS = {
  theme: 'system' as const,
  homeViewMode: 'list' as const,
  openLastVaultOnStart: false,
  lastVaultPath: 'C:/vaults/mine.vault',
  recentVaults: ['C:/vaults/mine.vault'],
  vaultLibrary: [
    {
      path: 'C:/vaults/mine.vault',
      alias: '工作',
      addedAt: '2026-12-28T10:00:00.000Z',
      lastOpenedAt: '2026-12-28T10:00:00.000Z'
    }
  ],
  backupReminderEnabled: true,
  autoBackupEnabled: true,
  closeToTray: true
}

describe('appSettingsSchema', () => {
  it('接受完整合法设置', () => {
    const result = appSettingsSchema.safeParse({
      ...VALID_SETTINGS,
      windowBounds: { width: 1280, height: 800, x: 10, y: 20 }
    })
    expect(result.success).toBe(true)
  })

  it('接受浅色、深色与跟随系统三种主题', () => {
    for (const theme of ['light', 'dark', 'system'] as const) {
      expect(appSettingsSchema.safeParse({ ...VALID_SETTINGS, theme }).success).toBe(true)
    }
  })

  it('接受网格与列表两种视图模式', () => {
    for (const homeViewMode of ['grid', 'list'] as const) {
      expect(appSettingsSchema.safeParse({ ...VALID_SETTINGS, homeViewMode }).success).toBe(true)
    }
    expect(appSettingsSchema.safeParse({ ...VALID_SETTINGS, homeViewMode: 'table' }).success).toBe(
      false
    )
  })

  it('拒绝未知字段与非法主题', () => {
    expect(appSettingsSchema.safeParse({ ...VALID_SETTINGS, unexpected: true }).success).toBe(false)
    expect(appSettingsSchema.safeParse({ ...VALID_SETTINGS, theme: 'auto' }).success).toBe(false)
    expect(appSettingsSchema.safeParse({ ...VALID_SETTINGS, theme: null }).success).toBe(false)
    expect(appSettingsSchema.safeParse({ ...VALID_SETTINGS, theme: 1 }).success).toBe(false)
  })

  it('拒绝超过 5 条的最近密码库', () => {
    const recentVaults = Array.from({ length: 6 }, (_, index) => `C:/vaults/${index}.vault`)
    expect(appSettingsSchema.safeParse({ ...VALID_SETTINGS, recentVaults }).success).toBe(false)
  })

  it('拒绝超过 50 条的密码库清单', () => {
    const vaultLibrary = Array.from({ length: 51 }, (_, index) => ({
      path: `C:/vaults/${index}.vault`,
      alias: null,
      addedAt: '2026-12-28T10:00:00.000Z',
      lastOpenedAt: null
    }))
    expect(appSettingsSchema.safeParse({ ...VALID_SETTINGS, vaultLibrary }).success).toBe(false)
  })

  it('结构不含凭据或密钥字段', () => {
    const parsed = appSettingsSchema.parse(VALID_SETTINGS)
    expect(Object.keys(parsed).sort()).toEqual([
      'autoBackupEnabled',
      'backupReminderEnabled',
      'closeToTray',
      'homeViewMode',
      'lastVaultPath',
      'openLastVaultOnStart',
      'recentVaults',
      'theme',
      'vaultLibrary'
    ])
  })
})

describe('vaultLibraryEntrySchema', () => {
  const valid = {
    path: 'C:/vaults/a.vault',
    alias: '工作',
    addedAt: '2026-12-28T10:00:00.000Z',
    lastOpenedAt: null
  }

  it('接受别名与空别名', () => {
    expect(vaultLibraryEntrySchema.safeParse(valid).success).toBe(true)
    expect(vaultLibraryEntrySchema.safeParse({ ...valid, alias: null }).success).toBe(true)
  })

  it('别名去首尾空白后校验 1–64 字符', () => {
    expect(vaultLibraryEntrySchema.safeParse({ ...valid, alias: '  工作  ' }).success).toBe(true)
    expect(vaultLibraryEntrySchema.safeParse({ ...valid, alias: '   ' }).success).toBe(false)
    expect(vaultLibraryEntrySchema.safeParse({ ...valid, alias: 'a'.repeat(65) }).success).toBe(
      false
    )
  })

  it('拒绝未知字段与缺失时间戳', () => {
    expect(vaultLibraryEntrySchema.safeParse({ ...valid, extra: 1 }).success).toBe(false)
    expect(
      vaultLibraryEntrySchema.safeParse({
        path: valid.path,
        alias: null,
        lastOpenedAt: null
      }).success
    ).toBe(false)
  })
})

describe('密码库清单 IPC 入参', () => {
  it('libraryAddInputSchema 接受路径与可选别名', () => {
    expect(libraryAddInputSchema.safeParse({ path: 'C:/vaults/a.vault' }).success).toBe(true)
    expect(
      libraryAddInputSchema.safeParse({ path: 'C:/vaults/a.vault', alias: '工作' }).success
    ).toBe(true)
    expect(libraryAddInputSchema.safeParse({ path: '' }).success).toBe(false)
    expect(libraryAddInputSchema.safeParse({ path: 'C:/a.vault', extra: 1 }).success).toBe(false)
  })

  it('libraryRemoveInputSchema 只接受路径', () => {
    expect(libraryRemoveInputSchema.safeParse({ path: 'C:/vaults/a.vault' }).success).toBe(true)
    expect(libraryRemoveInputSchema.safeParse({}).success).toBe(false)
  })

  it('libraryRenameInputSchema 要求合法别名', () => {
    expect(
      libraryRenameInputSchema.safeParse({ path: 'C:/vaults/a.vault', alias: '工作' }).success
    ).toBe(true)
    expect(
      libraryRenameInputSchema.safeParse({ path: 'C:/vaults/a.vault', alias: '  ' }).success
    ).toBe(false)
    expect(
      libraryRenameInputSchema.safeParse({ path: 'C:/vaults/a.vault', alias: 'a'.repeat(65) })
        .success
    ).toBe(false)
  })
})

describe('settingsPatchSchema', () => {
  it('接受空补丁与单个可编辑字段', () => {
    expect(settingsPatchSchema.safeParse({}).success).toBe(true)
    expect(settingsPatchSchema.safeParse({ theme: 'light' }).success).toBe(true)
    expect(settingsPatchSchema.safeParse({ theme: 'dark' }).success).toBe(true)
    expect(settingsPatchSchema.safeParse({ theme: 'system' }).success).toBe(true)
    expect(settingsPatchSchema.safeParse({ homeViewMode: 'grid' }).success).toBe(true)
    expect(settingsPatchSchema.safeParse({ homeViewMode: 'list' }).success).toBe(true)
    expect(settingsPatchSchema.safeParse({ backupReminderEnabled: false }).success).toBe(true)
    expect(settingsPatchSchema.safeParse({ autoBackupEnabled: false }).success).toBe(true)
    expect(settingsPatchSchema.safeParse({ openLastVaultOnStart: true }).success).toBe(true)
  })

  it('拒绝渲染进程直接修改最近密码库或未知字段', () => {
    expect(settingsPatchSchema.safeParse({ recentVaults: ['C:/x.vault'] }).success).toBe(false)
    expect(settingsPatchSchema.safeParse({ lastVaultPath: 'C:/x.vault' }).success).toBe(false)
    expect(settingsPatchSchema.safeParse({ theme: 'auto' }).success).toBe(false)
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
