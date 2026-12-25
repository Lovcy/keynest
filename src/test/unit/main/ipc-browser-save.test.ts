import { EventEmitter } from 'node:events'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import type { BrowserSaveBridge } from '../../../main/services/browser-save-bridge'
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

const replyMock = vi.fn()
let registered: Map<string, RegisteredHandler>

beforeAll(() => {
  registered = new Map<string, RegisteredHandler>()
  mocks.handle.mockImplementation((channel: string, handler: RegisteredHandler) => {
    registered.set(channel, handler)
  })

  registerIpcHandlers({
    session: { events: new EventEmitter() } as unknown as SessionService,
    clipboard: { setClearedListener: vi.fn() } as unknown as ClipboardService,
    shell: { openExternal: vi.fn(async () => undefined) },
    settings: {
      get: vi.fn(),
      isRecentPath: vi.fn(() => false),
      recordRecentVault: vi.fn(async () => undefined)
    } as unknown as SettingsService,
    browserSave: { reply: replyMock } as unknown as BrowserSaveBridge
  })
})

beforeEach(() => {
  replyMock.mockClear()
})

function replyHandler(): RegisteredHandler {
  const handler = registered.get(IPC_CHANNELS.browserSaveReply)
  if (!handler) throw new Error('browser:save-reply not registered')
  return handler
}

describe('browser:save-reply 通道', () => {
  it('注册回执通道并把合法回执转给委派服务', async () => {
    expect(registered.has(IPC_CHANNELS.browserSaveReply)).toBe(true)

    await expect(
      replyHandler()(
        {},
        { correlationId: 'corr-1', result: { outcome: 'created', credentialId: 'c1' } }
      )
    ).resolves.toEqual({ ok: true, data: undefined })

    expect(replyMock).toHaveBeenCalledWith({
      correlationId: 'corr-1',
      result: { outcome: 'created', credentialId: 'c1' }
    })
  })

  it('回执携带错误码时原样转交', async () => {
    await replyHandler()({}, { correlationId: 'corr-1', errorCode: 'E_ACCOUNT_EXISTS' })

    expect(replyMock).toHaveBeenCalledWith({
      correlationId: 'corr-1',
      errorCode: 'E_ACCOUNT_EXISTS'
    })
  })

  it('非法回执返回 E_INVALID_INPUT 且不转交', async () => {
    await expect(replyHandler()({}, { correlationId: '' })).resolves.toMatchObject({
      ok: false,
      error: { code: 'E_INVALID_INPUT' }
    })
    await expect(
      replyHandler()({}, { correlationId: 'corr-1', extra: true })
    ).resolves.toMatchObject({
      ok: false,
      error: { code: 'E_INVALID_INPUT' }
    })
    expect(replyMock).not.toHaveBeenCalled()
  })
})
