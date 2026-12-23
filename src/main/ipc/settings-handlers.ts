import { forgetRecentVaultInputSchema, settingsPatchSchema } from '@shared/schemas/settings'
import type { SettingsResult } from '@shared/types/ipc'
import type { SettingsService } from '../services/settings'
import { parseInput } from './handlers'

export interface SettingsHandlers {
  get(): SettingsResult
  update(input: unknown): Promise<SettingsResult>
  forgetRecent(input: unknown): Promise<SettingsResult>
}

export function createSettingsHandlers(service: SettingsService): SettingsHandlers {
  return {
    get() {
      return { settings: service.get() }
    },

    async update(input) {
      const patch = parseInput(settingsPatchSchema, input)
      return { settings: await service.update(patch) }
    },

    async forgetRecent(input) {
      const parsed = parseInput(forgetRecentVaultInputSchema, input)
      return { settings: await service.forgetRecentVault(parsed.path) }
    }
  }
}
