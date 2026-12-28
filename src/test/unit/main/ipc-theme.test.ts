import { EventEmitter } from 'node:events'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/constants'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import type { AppSettings, ThemeMode } from '@shared/types/settings'
import type { ClipboardService } from '../../../main/services/clipboard'
import type { SessionService } from '../../../main/services/session'
import type { SettingsService } from '../../../main/services/settings'

const mocks = vi.hoisted(() => ({
  handle: vi.fn(),
  getVersion: vi.fn(() => '0.1.0-test'),
  getAllWindows: vi.fn(() => []),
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
const settings: AppSettings = { ...DEFAULT_APP_SETTINGS, theme: 'system' }
const onThemeApplied = vi.fn()
const update = vi.fn(async (patch: Partial<AppSettings>) => {
  Object.assign(settings, patch)
  return { ...settings }
})

beforeAll(() => {
  mocks.handle.mockImplementation((channel: string, handler: RegisteredHandler) => {
    registered.set(channel, handler)
  })

  registerIpcHandlers({
    session: { events: new EventEmitter() } as unknown as SessionService,
    clipboard: { setClearedListener: vi.fn() } as unknown as ClipboardService,
    shell: { openExternal: vi.fn(async () => undefined) },
    settings: {
      get: () => ({ ...settings }),
      update,
      isRecentVaultPath: vi.fn(() => false),
      recordRecentVault: vi.fn(async () => undefined)
    } as unknown as SettingsService,
    onThemeApplied
  })
})

describe('settings:update 主题回调', () => {
  it('主题变化后调用原生主题同步', async () => {
    const handler = registered.get(IPC_CHANNELS.settingsUpdate)
    if (!handler) throw new Error('settings:update not registered')

    const result = await handler({}, { theme: 'dark' })
    expect(result).toMatchObject({ ok: true, data: { settings: { theme: 'dark' } } })
    expect(update).toHaveBeenCalledWith({ theme: 'dark' })
    expect(onThemeApplied).toHaveBeenCalledTimes(1)
    expect(onThemeApplied).toHaveBeenCalledWith('dark')
  })

  it('非主题字段变化不触发回调', async () => {
    const handler = registered.get(IPC_CHANNELS.settingsUpdate)
    if (!handler) throw new Error('settings:update not registered')

    await handler({}, { backupReminderEnabled: false })
    expect(onThemeApplied).not.toHaveBeenCalled()
  })

  it('主题回到浅色时同样回调', async () => {
    const handler = registered.get(IPC_CHANNELS.settingsUpdate)
    if (!handler) throw new Error('settings:update not registered')

    await handler({}, { theme: 'light' satisfies ThemeMode })
    expect(onThemeApplied).toHaveBeenLastCalledWith('light')
  })
})
