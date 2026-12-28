import { EventEmitter } from 'node:events'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/constants'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import type { ClipboardService } from '../../../main/services/clipboard'
import type { SessionService } from '../../../main/services/session'
import type { SettingsService } from '../../../main/services/settings'

const mocks = vi.hoisted(() => ({
  handle: vi.fn(),
  getVersion: vi.fn(() => '0.1.0-test'),
  getAllWindows: vi.fn(),
  showOpenDialog: vi.fn(),
  showSaveDialog: vi.fn()
}))

vi.mock('electron', () => ({
  app: { getVersion: mocks.getVersion },
  BrowserWindow: { getAllWindows: mocks.getAllWindows },
  dialog: {
    showOpenDialog: mocks.showOpenDialog,
    showSaveDialog: mocks.showSaveDialog
  },
  ipcMain: { handle: mocks.handle }
}))

import { registerIpcHandlers } from '../../../main/ipc'

type RegisteredHandler = (event: unknown, input: unknown) => Promise<unknown>

const registered = new Map<string, RegisteredHandler>()

const settings = {
  ...DEFAULT_APP_SETTINGS,
  theme: 'light' as const,
  openLastVaultOnStart: true,
  lastVaultPath: 'C:/vaults/a.vault',
  recentVaults: ['C:/vaults/a.vault']
}

// IPC 通道注册表在模块内是单例，整个文件只能注册一次。
beforeAll(() => {
  mocks.handle.mockImplementation((channel: string, handler: RegisteredHandler) => {
    registered.set(channel, handler)
  })

  registerIpcHandlers({
    session: { events: new EventEmitter() } as unknown as SessionService,
    clipboard: { setClearedListener: vi.fn() } as unknown as ClipboardService,
    shell: { openExternal: vi.fn(async () => undefined) },
    settings: {
      get: vi.fn(() => settings),
      isRecentVaultPath: vi.fn(() => false),
      recordRecentVault: vi.fn(async () => undefined)
    } as unknown as SettingsService
  })
})

describe('app:bootstrap 与 settings 通道', () => {
  it('返回已加载的设置与最近密码库，并注册设置通道', async () => {
    expect(registered.has(IPC_CHANNELS.settingsGet)).toBe(true)
    expect(registered.has(IPC_CHANNELS.settingsUpdate)).toBe(true)
    expect(registered.has(IPC_CHANNELS.settingsForgetRecent)).toBe(true)
    expect(registered.has(IPC_CHANNELS.passwordGenerate)).toBe(true)
    expect(registered.has(IPC_CHANNELS.backupList)).toBe(true)
    expect(registered.has(IPC_CHANNELS.backupCreate)).toBe(true)
    expect(registered.has(IPC_CHANNELS.backupVerify)).toBe(true)
    expect(registered.has(IPC_CHANNELS.backupRestore)).toBe(true)
    expect(registered.has(IPC_CHANNELS.vaultLibraryList)).toBe(true)
    expect(registered.has(IPC_CHANNELS.vaultLibraryAdd)).toBe(true)
    expect(registered.has(IPC_CHANNELS.vaultLibraryRemove)).toBe(true)
    expect(registered.has(IPC_CHANNELS.vaultLibraryRename)).toBe(true)
    expect(registered.has(IPC_CHANNELS.vaultRevealPath)).toBe(true)
    expect(registered.has(IPC_CHANNELS.vaultExportImportTemplate)).toBe(true)

    const bootstrap = registered.get(IPC_CHANNELS.appBootstrap)
    if (!bootstrap) throw new Error('app:bootstrap not registered')
    await expect(bootstrap({}, undefined)).resolves.toEqual({
      ok: true,
      data: {
        settings,
        recentVaults: settings.recentVaults,
        version: '0.1.0-test',
        platform: process.platform
      }
    })
  })

  it('导出对话框记住上一次所选目录作为默认位置', async () => {
    const pick = registered.get(IPC_CHANNELS.dialogPickExportPath)
    if (!pick) throw new Error('dialog:pick-export-path not registered')

    const firstDir = join(tmpdir(), 'keynest-first-dir')
    const secondDir = join(tmpdir(), 'keynest-second-dir')
    mocks.showSaveDialog
      .mockResolvedValueOnce({ canceled: false, filePath: join(firstDir, 'one.vault') })
      .mockResolvedValueOnce({ canceled: false, filePath: join(secondDir, 'two.vault') })

    await expect(pick({}, { defaultName: '甲库' })).resolves.toMatchObject({ ok: true })
    await expect(pick({}, { defaultName: '乙库' })).resolves.toMatchObject({ ok: true })

    const calls = mocks.showSaveDialog.mock.calls as unknown as Array<[Record<string, unknown>]>
    expect(calls).toHaveLength(2)
    expect(String(calls[0][0].defaultPath)).toContain('甲库')
    // 第二次弹出时，默认位置落在第一次选择的目录里
    expect(dirname(String(calls[1][0].defaultPath))).toBe(firstDir)
    expect(basename(String(calls[1][0].defaultPath))).toContain('乙库')
  })

  it('用户取消导出对话框时不写入任何文件', async () => {
    const pick = registered.get(IPC_CHANNELS.dialogPickExportPath)
    if (!pick) throw new Error('dialog:pick-export-path not registered')

    mocks.showSaveDialog.mockResolvedValueOnce({ canceled: true, filePath: '' })

    await expect(pick({}, { defaultName: '丙库' })).resolves.toEqual({
      ok: true,
      data: null
    })
  })
})
