import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { IPC_EVENTS } from '@shared/ipc-channels'
import type { ClipboardService } from '../../../main/services/clipboard'
import { SESSION_EVENTS } from '../../../main/services/session'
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

describe('锁定后的渲染进程重载', () => {
  it('清理剪贴板后广播锁定事件并重载存活窗口，跳过已销毁窗口', async () => {
    const events = new EventEmitter()
    const send = vi.fn()
    const reload = vi.fn()
    const destroyedSend = vi.fn()
    const destroyedReload = vi.fn()
    const liveWindow = {
      isDestroyed: () => false,
      webContents: { send, reload }
    }
    const destroyedWindow = {
      isDestroyed: () => true,
      webContents: { send: destroyedSend, reload: destroyedReload }
    }
    mocks.getAllWindows.mockReturnValue([liveWindow, destroyedWindow])

    const clearIfOwned = vi.fn(async () => null)
    const clipboard = {
      clearIfOwned,
      setClearedListener: vi.fn()
    } as unknown as ClipboardService

    registerIpcHandlers({
      session: { events } as unknown as SessionService,
      clipboard,
      shell: { openExternal: vi.fn(async () => undefined) },
      settings: {
        get: vi.fn(),
        isRecentVaultPath: vi.fn(() => false),
        recordRecentVault: vi.fn(async () => undefined)
      } as unknown as SettingsService
    })
    events.emit(SESSION_EVENTS.locked, { reason: 'manual' })

    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(clearIfOwned).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith(IPC_EVENTS.vaultLocked, { reason: 'manual' })
    expect(clearIfOwned.mock.invocationCallOrder[0]).toBeLessThan(send.mock.invocationCallOrder[0])
    expect(send.mock.invocationCallOrder[0]).toBeLessThan(reload.mock.invocationCallOrder[0])
    expect(destroyedSend).not.toHaveBeenCalled()
    expect(destroyedReload).not.toHaveBeenCalled()
  })
})
