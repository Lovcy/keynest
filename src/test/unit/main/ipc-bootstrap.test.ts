import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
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

describe('app:bootstrap 与 settings 通道', () => {
  it('返回已加载的设置与最近密码库，并注册设置通道', async () => {
    const registered = new Map<string, RegisteredHandler>()
    mocks.handle.mockImplementation((channel: string, handler: RegisteredHandler) => {
      registered.set(channel, handler)
    })

    const settings = {
      ...DEFAULT_APP_SETTINGS,
      theme: 'light' as const,
      openLastVaultOnStart: true,
      lastVaultPath: 'C:/vaults/a.vault',
      recentVaults: ['C:/vaults/a.vault']
    }
    const settingsService = {
      get: vi.fn(() => settings),
      isRecentVaultPath: vi.fn(() => false),
      recordRecentVault: vi.fn(async () => undefined)
    } as unknown as SettingsService

    registerIpcHandlers({
      session: { events: new EventEmitter() } as unknown as SessionService,
      clipboard: { setClearedListener: vi.fn() } as unknown as ClipboardService,
      shell: { openExternal: vi.fn(async () => undefined) },
      settings: settingsService
    })

    expect(registered.has(IPC_CHANNELS.settingsGet)).toBe(true)
    expect(registered.has(IPC_CHANNELS.settingsUpdate)).toBe(true)
    expect(registered.has(IPC_CHANNELS.settingsForgetRecent)).toBe(true)
    expect(registered.has(IPC_CHANNELS.passwordGenerate)).toBe(true)
    expect(registered.has(IPC_CHANNELS.backupList)).toBe(true)
    expect(registered.has(IPC_CHANNELS.backupCreate)).toBe(true)
    expect(registered.has(IPC_CHANNELS.backupVerify)).toBe(true)
    expect(registered.has(IPC_CHANNELS.backupRestore)).toBe(true)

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
})
