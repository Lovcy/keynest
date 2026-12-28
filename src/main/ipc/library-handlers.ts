import type { VaultLibraryResult } from '@shared/types/ipc'
import {
  libraryAddInputSchema,
  libraryRemoveInputSchema,
  libraryRenameInputSchema,
  libraryRevealPathInputSchema
} from '@shared/schemas/settings'
import { VaultError } from '../services/errors'
import { isVaultFilePath, isVaultPathGranted } from '../services/paths'
import type { SettingsService } from '../services/settings'
import { parseInput } from './handlers'

export interface LibraryHandlers {
  list(): VaultLibraryResult
  add(input: unknown): Promise<VaultLibraryResult>
  remove(input: unknown): Promise<VaultLibraryResult>
  rename(input: unknown): Promise<VaultLibraryResult>
  revealPath(input: unknown): void
}

export interface LibraryHandlerOptions {
  /** 最近列表中的路径同样允许登记，与打开密码库的判定保持一致。 */
  isRecentPath?: (path: string) => boolean
  /** 在系统文件管理器中定位文件；只接受已知密码库路径。 */
  reveal?: (path: string) => void
}

/**
 * 密码库清单 IPC：只读写非敏感元数据（路径、别名与时间戳）。
 * 路径必须来自系统对话框授权或最近列表，渲染进程无法构造任意路径。
 */
export function createLibraryHandlers(
  settings: SettingsService,
  options: LibraryHandlerOptions = {}
): LibraryHandlers {
  const canRegister = (path: string): boolean =>
    isVaultFilePath(path) && (isVaultPathGranted(path) || options.isRecentPath?.(path) === true)

  return {
    list() {
      return { vaultLibrary: settings.getVaultLibrary() }
    },

    async add(input) {
      const parsed = parseInput(libraryAddInputSchema, input)
      if (!canRegister(parsed.path)) throw new VaultError('E_INVALID_INPUT')
      return { vaultLibrary: await settings.addVaultEntry(parsed.path, parsed.alias) }
    },

    async remove(input) {
      const parsed = parseInput(libraryRemoveInputSchema, input)
      return { vaultLibrary: await settings.removeVaultEntry(parsed.path) }
    },

    async rename(input) {
      const parsed = parseInput(libraryRenameInputSchema, input)
      return { vaultLibrary: await settings.renameVaultEntry(parsed.path, parsed.alias) }
    },

    revealPath(input) {
      const parsed = parseInput(libraryRevealPathInputSchema, input)
      // 只定位已知密码库，渲染进程无法让主进程打开任意路径。
      if (!settings.isKnownVaultPath(parsed.path)) throw new VaultError('E_INVALID_INPUT')
      options.reveal?.(parsed.path)
    }
  }
}
