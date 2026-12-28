import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { IPC_CHANNELS, IPC_EVENTS } from '@shared/ipc-channels'
import type { ClipboardClearedEvent } from '@shared/types/ipc'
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

describe('关闭密码库与清除广播', () => {
  it('关闭后清理剪贴板，并注册快捷操作通道与清除事件广播', async () => {
    const send = vi.fn()
    const reload = vi.fn()
    const liveWindow = { isDestroyed: () => false, webContents: { send, reload } }
    mocks.getAllWindows.mockReturnValue([liveWindow])

    const registered = new Map<string, RegisteredHandler>()
    mocks.handle.mockImplementation((channel: string, handler: RegisteredHandler) => {
      registered.set(channel, handler)
    })

    const close = vi.fn(async () => undefined)
    const clearIfOwned = vi.fn(async () => null)
    const clipboardState: {
      clearedListener: ((event: ClipboardClearedEvent) => void) | null
    } = { clearedListener: null }
    const clipboard = {
      clearIfOwned,
      setClearedListener: vi.fn((listener: (event: ClipboardClearedEvent) => void) => {
        clipboardState.clearedListener = listener
      })
    } as unknown as ClipboardService
    const session = {
      events: new EventEmitter(),
      close,
      getSession: () => ({ status: 'unlocked', filePath: null, vaultName: '测试' })
    } as unknown as SessionService

    registerIpcHandlers({
      session,
      clipboard,
      shell: { openExternal: vi.fn(async () => undefined) },
      settings: {
        get: vi.fn(),
        isRecentVaultPath: vi.fn(() => false),
        recordRecentVault: vi.fn(async () => undefined)
      } as unknown as SettingsService
    })

    expect(registered.has(IPC_CHANNELS.clipboardCopy)).toBe(true)
    expect(registered.has(IPC_CHANNELS.clipboardClear)).toBe(true)
    expect(registered.has(IPC_CHANNELS.shellOpenUrl)).toBe(true)

    const closeHandler = registered.get(IPC_CHANNELS.vaultClose)
    if (!closeHandler) throw new Error('vault:close not registered')
    await expect(closeHandler({}, undefined)).resolves.toEqual({ ok: true, data: undefined })

    expect(close).toHaveBeenCalledTimes(1)
    expect(clearIfOwned).toHaveBeenCalledTimes(1)
    expect(close.mock.invocationCallOrder[0]).toBeLessThan(clearIfOwned.mock.invocationCallOrder[0])
    expect(reload).not.toHaveBeenCalled()

    clipboardState.clearedListener?.({ kind: 'password', cleared: true })
    expect(send).toHaveBeenCalledWith(IPC_EVENTS.clipboardCleared, {
      kind: 'password',
      cleared: true
    })
  })
})
