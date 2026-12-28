// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/constants'
import type { AppSettings } from '@shared/types/settings'
import type { WorkbenchApi } from '@shared/types/ipc'
import { App } from '../../../renderer/src/App'
import { resetSessionBridgeBootstrapForTests } from '../../../renderer/src/components/SessionBridge'
import { useSessionStore } from '../../../renderer/src/stores/session-store'
import { useSettingsStore } from '../../../renderer/src/stores/settings-store'

function settings(overrides: Partial<AppSettings> = {}): AppSettings {
  return { ...DEFAULT_APP_SETTINGS, recentVaults: [], ...overrides }
}

function installMockApi(initialSettings: AppSettings) {
  const api = {
    app: {
      bootstrap: vi.fn(async () => ({
        ok: true as const,
        data: {
          settings: initialSettings,
          recentVaults: initialSettings.recentVaults,
          version: '0.2.0',
          platform: 'win32'
        }
      }))
    },
    vault: {
      getSession: vi.fn(async () => ({
        ok: true as const,
        data: { status: 'welcome' as const, filePath: null, vaultName: null }
      })),
      lock: vi.fn(async () => ({ ok: true as const, data: undefined })),
      close: vi.fn(async () => ({ ok: true as const, data: undefined })),
      open: vi.fn(async () => ({
        ok: true as const,
        data: { filePath: 'C:\\demo\\fake.vault', locked: true as const }
      }))
    },
    session: {
      touch: vi.fn(async () => ({ ok: true as const, data: undefined }))
    },
    events: {
      onLocked: vi.fn(() => () => undefined),
      onLockPending: vi.fn(() => () => undefined),
      onSaveError: vi.fn(() => () => undefined),
      onClipboardCleared: vi.fn(() => () => undefined),
      onBrowserSaveRequest: vi.fn(() => () => undefined)
    },
    settings: {
      update: vi.fn(async () => ({ ok: true as const, data: { settings: initialSettings } }))
    }
  }
  Object.defineProperty(window, 'workbench', {
    configurable: true,
    writable: true,
    value: api as unknown as WorkbenchApi
  })
  return api
}

function installMatchMedia(initialDark: boolean) {
  let matches = initialDark
  const listeners = new Set<(event: { matches: boolean }) => void>()
  const media = {
    get matches() {
      return matches
    },
    media: '(prefers-color-scheme: dark)',
    onchange: null,
    addEventListener: (_type: string, listener: (event: { matches: boolean }) => void) => {
      listeners.add(listener)
    },
    removeEventListener: (_type: string, listener: (event: { matches: boolean }) => void) => {
      listeners.delete(listener)
    },
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false
  }
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: () => media
  })
  return {
    emit(nextMatches: boolean) {
      matches = nextMatches
      for (const listener of listeners) listener({ matches: nextMatches })
    }
  }
}

beforeEach(() => {
  resetSessionBridgeBootstrapForTests()
  useSettingsStore.getState().reset()
  useSessionStore.setState({
    status: 'boot',
    filePath: null,
    vaultName: null,
    bootstrapped: false,
    lockReason: null,
    error: null
  })
  installMatchMedia(false)
})

describe('App 主题', () => {
  it('引导后应用设置主题，切换主题时同步文档标记', async () => {
    installMockApi(settings({ theme: 'system' }))
    render(<App />)

    await screen.findByRole('heading', { name: '钥匣 · KeyNest' })
    expect(document.documentElement.dataset['theme']).toBe('system')
    expect(document.documentElement.dataset['resolvedTheme']).toBe('light')

    act(() => useSettingsStore.getState().apply(settings({ theme: 'light' })))

    expect(document.documentElement.dataset['theme']).toBe('light')
    expect(document.documentElement.dataset['resolvedTheme']).toBe('light')
  })

  it('深色偏好下生效主题为深色', async () => {
    installMockApi(settings({ theme: 'dark' }))
    render(<App />)

    await screen.findByRole('heading', { name: '钥匣 · KeyNest' })
    expect(document.documentElement.dataset['theme']).toBe('dark')
    expect(document.documentElement.dataset['resolvedTheme']).toBe('dark')
  })

  it('跟随系统时随系统主题变化实时重解析', async () => {
    installMockApi(settings({ theme: 'system' }))
    const media = installMatchMedia(true)
    render(<App />)

    await screen.findByRole('heading', { name: '钥匣 · KeyNest' })
    expect(document.documentElement.dataset['resolvedTheme']).toBe('dark')

    act(() => media.emit(false))
    expect(document.documentElement.dataset['resolvedTheme']).toBe('light')
    expect(document.documentElement.dataset['theme']).toBe('system')

    act(() => media.emit(true))
    expect(document.documentElement.dataset['resolvedTheme']).toBe('dark')
  })

  it('显式深色不随系统切换改变', async () => {
    installMockApi(settings({ theme: 'dark' }))
    const media = installMatchMedia(false)
    render(<App />)

    await screen.findByRole('heading', { name: '钥匣 · KeyNest' })
    act(() => media.emit(true))
    expect(document.documentElement.dataset['resolvedTheme']).toBe('dark')
  })
})
