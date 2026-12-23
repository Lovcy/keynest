// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/constants'
import type { Result } from '@shared/types/common'
import type { AppBootstrap, SettingsResult, WorkbenchApi } from '@shared/types/ipc'
import type { AppSettings } from '@shared/types/settings'
import { useSettingsStore } from '../../../renderer/src/stores/settings-store'

function settings(overrides: Partial<AppSettings> = {}): AppSettings {
  return { ...DEFAULT_APP_SETTINGS, recentVaults: [], ...overrides }
}

function installMockApi() {
  const api = {
    app: {
      bootstrap: vi.fn(async (): Promise<Result<AppBootstrap>> => ({
        ok: true as const,
        data: {
          settings: settings({ theme: 'light' as const }),
          recentVaults: [],
          version: '0.2.0',
          platform: 'win32'
        }
      }))
    },
    settings: {
      update: vi.fn(async (): Promise<Result<SettingsResult>> => ({
        ok: true as const,
        data: { settings: settings({ openLastVaultOnStart: true }) }
      })),
      forgetRecent: vi.fn(async (): Promise<Result<SettingsResult>> => ({
        ok: true as const,
        data: { settings: settings() }
      }))
    }
  }
  Object.defineProperty(window, 'workbench', {
    configurable: true,
    writable: true,
    value: api as unknown as WorkbenchApi
  })
  return api
}

beforeEach(() => {
  useSettingsStore.getState().reset()
})

describe('settings-store', () => {
  it('默认使用共享默认设置', () => {
    expect(useSettingsStore.getState().settings).toEqual(settings())
    expect(useSettingsStore.getState().loaded).toBe(false)
  })

  it('加载引导数据并写入设置', async () => {
    installMockApi()

    await useSettingsStore.getState().load()

    expect(useSettingsStore.getState()).toMatchObject({
      loaded: true,
      error: null,
      settings: settings({ theme: 'light' })
    })
  })

  it('加载失败时保留默认设置并记录错误', async () => {
    const api = installMockApi()
    api.app.bootstrap.mockResolvedValueOnce({
      ok: false as const,
      error: { code: 'E_INTERNAL', message: '设置读取失败' }
    })

    await useSettingsStore.getState().load()

    expect(useSettingsStore.getState()).toMatchObject({
      loaded: false,
      error: '设置读取失败',
      settings: settings()
    })
  })

  it('更新成功后应用主进程返回的设置', async () => {
    const api = installMockApi()

    await expect(useSettingsStore.getState().update({ openLastVaultOnStart: true })).resolves.toBe(
      true
    )

    expect(api.settings.update).toHaveBeenCalledWith({ openLastVaultOnStart: true })
    expect(useSettingsStore.getState()).toMatchObject({
      error: null,
      settings: settings({ openLastVaultOnStart: true })
    })
  })

  it('更新失败时保留旧设置并记录错误', async () => {
    const api = installMockApi()
    useSettingsStore.getState().apply(settings({ theme: 'light' }))
    api.settings.update.mockResolvedValueOnce({
      ok: false as const,
      error: { code: 'E_SAVE_FAILED', message: '设置保存失败' }
    })

    await expect(useSettingsStore.getState().update({ theme: 'system' })).resolves.toBe(false)

    expect(useSettingsStore.getState()).toMatchObject({
      error: '设置保存失败',
      settings: settings({ theme: 'light' })
    })
  })

  it('应用接口缺失时加载与更新均返回错误', async () => {
    Object.defineProperty(window, 'workbench', {
      configurable: true,
      writable: true,
      value: undefined
    })

    await useSettingsStore.getState().load()
    expect(useSettingsStore.getState().error).toBe('应用接口不可用')

    await expect(useSettingsStore.getState().update({ theme: 'light' })).resolves.toBe(false)
  })
})
