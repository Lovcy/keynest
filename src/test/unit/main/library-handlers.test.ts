import { describe, expect, it, vi } from 'vitest'
import type { VaultLibraryEntry } from '@shared/types/settings'
import { createLibraryHandlers } from '../../../main/ipc/library-handlers'
import { grantVaultPath, resetVaultPathGrants } from '../../../main/services/paths'
import type { SettingsService } from '../../../main/services/settings'

function entry(path: string, alias: string | null = null): VaultLibraryEntry {
  return {
    path,
    alias,
    addedAt: '2026-12-28T10:00:00.000Z',
    lastOpenedAt: null
  }
}

function createSettings(overrides: Partial<SettingsService> = {}): SettingsService {
  return {
    getVaultLibrary: vi.fn(() => [entry('C:/vaults/a.vault', '工作')]),
    addVaultEntry: vi.fn(async () => [entry('C:/vaults/a.vault', '工作')]),
    removeVaultEntry: vi.fn(async () => []),
    renameVaultEntry: vi.fn(async () => [entry('C:/vaults/a.vault', '新名')]),
    isKnownVaultPath: vi.fn((path: string) => path === 'C:/vaults/a.vault'),
    ...overrides
  } as unknown as SettingsService
}

describe('密码库清单 IPC', () => {
  it('list 返回清单且不包含凭据内容', () => {
    const handlers = createLibraryHandlers(createSettings())
    expect(handlers.list()).toEqual({
      vaultLibrary: [entry('C:/vaults/a.vault', '工作')]
    })
  })

  it('add 拒绝未授权的路径', async () => {
    resetVaultPathGrants()
    const handlers = createLibraryHandlers(createSettings())
    await expect(handlers.add({ path: 'C:/vaults/not-granted.vault' })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
  })

  it('add 拒绝非 .vault 扩展名', async () => {
    resetVaultPathGrants()
    grantVaultPath('C:/vaults/export.csv')
    const handlers = createLibraryHandlers(createSettings())
    await expect(handlers.add({ path: 'C:/vaults/export.csv' })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
  })

  it('add 接受已授权的 .vault 路径并透传别名', async () => {
    resetVaultPathGrants()
    grantVaultPath('C:/vaults/a.vault')
    const settings = createSettings()
    const handlers = createLibraryHandlers(settings)

    await handlers.add({ path: 'C:/vaults/a.vault', alias: '工作' })
    expect(settings.addVaultEntry).toHaveBeenCalledWith('C:/vaults/a.vault', '工作')
  })

  it('add 拒绝非法别名与未知字段', async () => {
    resetVaultPathGrants()
    grantVaultPath('C:/vaults/a.vault')
    const handlers = createLibraryHandlers(createSettings())

    await expect(handlers.add({ path: 'C:/vaults/a.vault', alias: '  ' })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
    await expect(
      handlers.add({ path: 'C:/vaults/a.vault', alias: 'a'.repeat(65) })
    ).rejects.toMatchObject({ code: 'E_INVALID_INPUT' })
    await expect(handlers.add({ path: 'C:/vaults/a.vault', extra: 1 })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
  })

  it('add 允许最近列表中的路径', async () => {
    resetVaultPathGrants()
    const settings = createSettings()
    const handlers = createLibraryHandlers(settings, {
      isRecentPath: (path) => path === 'C:/vaults/recent.vault'
    })

    await handlers.add({ path: 'C:/vaults/recent.vault' })
    expect(settings.addVaultEntry).toHaveBeenCalledWith('C:/vaults/recent.vault', undefined)
  })

  it('remove 只透传路径', async () => {
    const settings = createSettings()
    const handlers = createLibraryHandlers(settings)

    await handlers.remove({ path: 'C:/vaults/a.vault' })
    expect(settings.removeVaultEntry).toHaveBeenCalledWith('C:/vaults/a.vault')

    await expect(handlers.remove({})).rejects.toMatchObject({ code: 'E_INVALID_INPUT' })
  })

  it('rename 要求合法别名且不要求解锁', async () => {
    const settings = createSettings()
    const handlers = createLibraryHandlers(settings)

    await handlers.rename({ path: 'C:/vaults/a.vault', alias: '新名' })
    expect(settings.renameVaultEntry).toHaveBeenCalledWith('C:/vaults/a.vault', '新名')

    await expect(
      handlers.rename({ path: 'C:/vaults/a.vault', alias: '   ' })
    ).rejects.toMatchObject({ code: 'E_INVALID_INPUT' })
    await expect(handlers.rename({ path: 'C:/vaults/a.vault' })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
  })

  it('revealPath 只定位已知密码库', () => {
    const reveal = vi.fn()
    const handlers = createLibraryHandlers(createSettings(), { reveal })

    handlers.revealPath({ path: 'C:/vaults/a.vault' })
    expect(reveal).toHaveBeenCalledWith('C:/vaults/a.vault')

    expect(() => handlers.revealPath({ path: 'C:/Windows/System32/cmd.exe' })).toThrowError(
      expect.objectContaining({ code: 'E_INVALID_INPUT' })
    )
    expect(reveal).toHaveBeenCalledTimes(1)
  })
})
