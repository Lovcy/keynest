import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/constants'
import { createSettingsHandlers } from '../../../main/ipc/settings-handlers'
import { SettingsService } from '../../../main/services/settings'

let directory: string
let service: SettingsService
let handlers: ReturnType<typeof createSettingsHandlers>

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'keynest-settings-handlers-'))
  service = new SettingsService({ filePath: join(directory, 'settings.json') })
  await service.load()
  handlers = createSettingsHandlers(service)
})

afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true })
})

describe('settings:get', () => {
  it('返回当前完整设置', () => {
    expect(handlers.get()).toEqual({ settings: DEFAULT_APP_SETTINGS })
  })
})

describe('settings:update', () => {
  it('局部更新并持久化', async () => {
    const result = await handlers.update({ theme: 'light' })
    expect(result.settings.theme).toBe('light')
    expect(result.settings.openLastVaultOnStart).toBe(DEFAULT_APP_SETTINGS.openLastVaultOnStart)

    const reloaded = new SettingsService({ filePath: join(directory, 'settings.json') })
    expect((await reloaded.load()).theme).toBe('light')
  })

  it('接受深色主题并持久化', async () => {
    const result = await handlers.update({ theme: 'dark' })
    expect(result.settings.theme).toBe('dark')

    const reloaded = new SettingsService({ filePath: join(directory, 'settings.json') })
    expect((await reloaded.load()).theme).toBe('dark')
  })

  it('主题变化时回调一次，其他字段不回调', async () => {
    const onThemeApplied = vi.fn()
    const withCallback = createSettingsHandlers(service, { onThemeApplied })

    await withCallback.update({ theme: 'dark' })
    expect(onThemeApplied).toHaveBeenCalledTimes(1)
    expect(onThemeApplied).toHaveBeenCalledWith('dark')

    await withCallback.update({ openLastVaultOnStart: false })
    expect(onThemeApplied).toHaveBeenCalledTimes(1)
  })

  it('原生主题回调抛错不影响已保存的设置', async () => {
    const failing = createSettingsHandlers(service, {
      onThemeApplied: () => {
        throw new Error('native theme failed')
      }
    })

    const result = await failing.update({ theme: 'dark' })
    expect(result.settings.theme).toBe('dark')
    expect(service.get().theme).toBe('dark')
  })

  it('拒绝未知字段与非法值', async () => {
    await expect(handlers.update({ unknown: true })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
    await expect(handlers.update({ theme: 'auto' })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
    await expect(handlers.update({ recentVaults: ['C:/vaults/a.vault'] })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
  })

  it('保存失败透传 E_SAVE_FAILED', async () => {
    const blocker = join(directory, 'blocked')
    await fs.writeFile(blocker, 'not-a-directory')
    const failing = new SettingsService({ filePath: join(blocker, 'settings.json') })
    await failing.load()
    const failingHandlers = createSettingsHandlers(failing)
    await expect(failingHandlers.update({ theme: 'light' })).rejects.toMatchObject({
      code: 'E_SAVE_FAILED'
    })
    expect(failing.get().theme).toBe(DEFAULT_APP_SETTINGS.theme)
  })
})

describe('settings:forget-recent', () => {
  it('移除存在记录并返回更新后的设置', async () => {
    await service.recordRecentVault('C:/vaults/a.vault')
    const result = await handlers.forgetRecent({ path: 'c:/vaults/A.vault' })
    expect(result.settings.recentVaults).toEqual([])
    expect(result.settings.lastVaultPath).toBeNull()
  })

  it('移除不存在的记录不报错', async () => {
    const before = handlers.get()
    const result = await handlers.forgetRecent({ path: 'C:/vaults/missing.vault' })
    expect(result).toEqual(before)
  })

  it('非法入参返回 E_INVALID_INPUT', async () => {
    await expect(handlers.forgetRecent({ path: '' })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
    await expect(handlers.forgetRecent({ path: 'C:/a.vault', extra: 1 })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
  })
})
