import { forgetRecentVaultInputSchema, settingsPatchSchema } from '@shared/schemas/settings'
import type { SettingsResult } from '@shared/types/ipc'
import type { ThemeMode } from '@shared/types/settings'
import type { SettingsService } from '../services/settings'
import { parseInput } from './handlers'

export interface SettingsHandlers {
  get(): SettingsResult
  update(input: unknown): Promise<SettingsResult>
  forgetRecent(input: unknown): Promise<SettingsResult>
}

export interface SettingsHandlerOptions {
  /** 主题写入成功后同步原生窗口与菜单；失败不影响设置保存。 */
  onThemeApplied?: (theme: ThemeMode) => void
}

export function createSettingsHandlers(
  service: SettingsService,
  options: SettingsHandlerOptions = {}
): SettingsHandlers {
  return {
    get() {
      return { settings: service.get() }
    },

    async update(input) {
      const patch = parseInput(settingsPatchSchema, input)
      const previousTheme = service.get().theme
      const settings = await service.update(patch)
      if (settings.theme !== previousTheme) {
        try {
          options.onThemeApplied?.(settings.theme)
        } catch {
          // 原生主题应用失败只影响外观，不应把已保存的设置报告为失败。
        }
      }
      return { settings }
    },

    async forgetRecent(input) {
      const parsed = parseInput(forgetRecentVaultInputSchema, input)
      return { settings: await service.forgetRecentVault(parsed.path) }
    }
  }
}
