import { create } from 'zustand'
import { DEFAULT_APP_SETTINGS } from '@shared/constants'
import type { SettingsPatch } from '@shared/schemas/settings'
import type { AppSettings } from '@shared/types/settings'

interface SettingsState {
  settings: AppSettings
  /** 应用版本，来自 `app:bootstrap`；用于设置页「关于」卡片。 */
  appVersion: string | null
  loaded: boolean
  error: string | null
  apply: (settings: AppSettings) => void
  load: () => Promise<void>
  update: (patch: SettingsPatch) => Promise<boolean>
  setError: (error: string | null) => void
  reset: () => void
}

function defaultSettings(): AppSettings {
  return { ...DEFAULT_APP_SETTINGS, recentVaults: [] }
}

/** 应用级设置只保存在主进程；本 store 持有本次运行的可编辑副本。 */
export const useSettingsStore = create<SettingsState>((set) => ({
  settings: defaultSettings(),
  appVersion: null,
  loaded: false,
  error: null,

  apply: (settings) => set({ settings, loaded: true, error: null }),

  load: async () => {
    if (typeof window === 'undefined' || !window.workbench) {
      set({ error: '应用接口不可用' })
      return
    }
    const result = await window.workbench.app.bootstrap()
    if (!result.ok) {
      set({ error: result.error.message })
      return
    }
    set({
      settings: result.data.settings,
      appVersion: result.data.version,
      loaded: true,
      error: null
    })
  },

  update: async (patch) => {
    if (typeof window === 'undefined' || !window.workbench) {
      set({ error: '应用接口不可用' })
      return false
    }
    const result = await window.workbench.settings.update(patch)
    if (!result.ok) {
      set({ error: result.error.message })
      return false
    }
    set({ settings: result.data.settings, error: null })
    return true
  },

  setError: (error) => set({ error }),

  reset: () => set({ settings: defaultSettings(), appVersion: null, loaded: false, error: null })
}))
