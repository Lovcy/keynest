import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/constants'
import { resolveSettingsPath, SettingsService } from '../../../main/services/settings'

const NOW = new Date(2026, 11, 19, 10, 30, 45, 123)

let directory: string
let filePath: string

function createService(path = filePath): SettingsService {
  return new SettingsService({ filePath: path, now: () => NOW })
}

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'keynest-settings-'))
  filePath = join(directory, 'settings.json')
})

afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true })
})

describe('设置加载', () => {
  it('首次运行返回默认值且不创建文件', async () => {
    const service = createService()
    expect(await service.load()).toEqual(DEFAULT_APP_SETTINGS)
    await expect(fs.stat(filePath)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('逐字段恢复：合法字段保留，非法字段回退默认并丢弃未知字段', async () => {
    await fs.writeFile(
      filePath,
      JSON.stringify({
        theme: 'dark',
        openLastVaultOnStart: true,
        lastVaultPath: 123,
        recentVaults: [
          'C:/vaults/a.vault',
          'c:/vaults/A.vault',
          'C:/vaults/b.vault',
          'C:/vaults/c.vault',
          'C:/vaults/d.vault',
          'C:/vaults/e.vault',
          'C:/vaults/f.vault'
        ],
        backupReminderEnabled: 'yes',
        autoBackupEnabled: 'yes',
        unknown: 'ignored'
      })
    )

    const service = createService()
    const settings = await service.load()
    expect(settings.theme).toBe('system')
    expect(settings.openLastVaultOnStart).toBe(true)
    expect(settings.lastVaultPath).toBeNull()
    expect(settings.backupReminderEnabled).toBe(true)
    expect(settings.autoBackupEnabled).toBe(true)
    expect(settings.recentVaults).toHaveLength(5)
    expect(settings.recentVaults.slice(0, 2)).toEqual(['C:/vaults/a.vault', 'C:/vaults/b.vault'])
    expect(settings).not.toHaveProperty('unknown')
  })

  it('整体损坏时隔离原文件并使用默认值', async () => {
    await fs.writeFile(filePath, '{ not-json')
    const service = createService()
    expect(await service.load()).toEqual(DEFAULT_APP_SETTINGS)

    const entries = await fs.readdir(directory)
    expect(entries).toContain('settings.json.corrupt-20261219T103045123')
  })

  it('超过大小上限的文件按损坏处理', async () => {
    await fs.writeFile(filePath, 'x'.repeat(70 * 1024))
    const service = createService()
    expect(await service.load()).toEqual(DEFAULT_APP_SETTINGS)
    const entries = await fs.readdir(directory)
    expect(entries.some((entry) => entry.startsWith('settings.json.corrupt-'))).toBe(true)
  })
})

describe('启动设置迁移', () => {
  it('旧设置文件把启动打开迁移为开启并写入版本号', async () => {
    await fs.writeFile(
      filePath,
      JSON.stringify({
        openLastVaultOnStart: false,
        lastVaultPath: 'C:/vaults/a.vault',
        recentVaults: ['C:/vaults/a.vault']
      })
    )

    const service = createService()
    const settings = await service.load()
    expect(settings.openLastVaultOnStart).toBe(true)

    const raw = JSON.parse(await fs.readFile(filePath, 'utf8'))
    expect(raw.settingsVersion).toBe(2)
    expect(raw.openLastVaultOnStart).toBe(true)
  })

  it('迁移后用户关闭在后续启动保持', async () => {
    await fs.writeFile(filePath, JSON.stringify({ openLastVaultOnStart: false }))
    const first = createService()
    await first.load()
    await first.update({ openLastVaultOnStart: false })

    const reloaded = createService()
    expect((await reloaded.load()).openLastVaultOnStart).toBe(false)
  })

  it('迁移写盘失败时仍按开启处理且不阻塞启动', async () => {
    await fs.writeFile(filePath, JSON.stringify({ openLastVaultOnStart: false }))
    const rename = vi
      .spyOn(fs, 'rename')
      .mockImplementationOnce(() => Promise.reject(new Error('disk full')))

    const service = createService()
    const settings = await service.load()
    rename.mockRestore()

    expect(settings.openLastVaultOnStart).toBe(true)
    const raw = JSON.parse(await fs.readFile(filePath, 'utf8'))
    expect(raw.settingsVersion).toBeUndefined()
  })
})

describe('设置更新', () => {
  it('成功写入后重新加载保持一致', async () => {
    const service = createService()
    await service.load()
    await service.update({ theme: 'light', backupReminderEnabled: false, autoBackupEnabled: false })

    const reloaded = createService()
    const settings = await reloaded.load()
    expect(settings.theme).toBe('light')
    expect(settings.backupReminderEnabled).toBe(false)
    expect(settings.autoBackupEnabled).toBe(false)
    expect(settings.openLastVaultOnStart).toBe(DEFAULT_APP_SETTINGS.openLastVaultOnStart)

    const raw = JSON.parse(await fs.readFile(filePath, 'utf8'))
    expect(Object.keys(raw).sort()).toEqual([
      'autoBackupEnabled',
      'backupReminderEnabled',
      'lastVaultPath',
      'openLastVaultOnStart',
      'recentVaults',
      'settingsVersion',
      'theme'
    ])
    expect(await fs.readFile(filePath, 'utf8')).not.toMatch(/password|secret|credential/i)
  })

  it('写入失败返回 E_SAVE_FAILED 且内存与磁盘保持不变', async () => {
    const blocker = join(directory, 'blocked')
    await fs.writeFile(blocker, 'not-a-directory')
    const service = new SettingsService({
      filePath: join(blocker, 'settings.json'),
      now: () => NOW
    })
    await service.load()
    await expect(service.update({ theme: 'light' })).rejects.toMatchObject({
      code: 'E_SAVE_FAILED'
    })
    expect(service.get().theme).toBe(DEFAULT_APP_SETTINGS.theme)
  })
})

describe('最近密码库', () => {
  it('记录去重、移动到首位并最多保留 5 条', async () => {
    const service = createService()
    await service.load()
    for (const name of ['a', 'b', 'c', 'd', 'e', 'f']) {
      await service.recordRecentVault(`C:/vaults/${name}.vault`)
    }

    expect(service.get().recentVaults).toEqual([
      'C:/vaults/f.vault',
      'C:/vaults/e.vault',
      'C:/vaults/d.vault',
      'C:/vaults/c.vault',
      'C:/vaults/b.vault'
    ])
    expect(service.getLastVaultPath()).toBe('C:/vaults/f.vault')

    await service.recordRecentVault('c:/vaults/C.vault')
    const recent = service.get().recentVaults
    expect(recent[0]).toBe('c:/vaults/C.vault')
    expect(recent).toHaveLength(5)
    expect(recent.filter((entry) => entry.toLowerCase().endsWith('/c.vault'))).toHaveLength(1)
    expect(service.isRecentVaultPath('C:/VAULTS/A.VAULT')).toBe(false)
    expect(service.isRecentVaultPath('C:/VAULTS/C.VAULT')).toBe(true)
  })

  it('移除最近记录并清理匹配的上次路径', async () => {
    const service = createService()
    await service.load()
    await service.recordRecentVault('C:/vaults/a.vault')
    const settings = await service.forgetRecentVault('c:/vaults/A.vault')
    expect(settings.recentVaults).toEqual([])
    expect(settings.lastVaultPath).toBeNull()

    const missing = await service.forgetRecentVault('C:/vaults/missing.vault')
    expect(missing.recentVaults).toEqual([])
  })

  it('持久化后可被新实例识别为最近路径', async () => {
    const service = createService()
    await service.load()
    await service.recordRecentVault('C:/vaults/persisted.vault')

    const reloaded = createService()
    await reloaded.load()
    expect(reloaded.isRecentVaultPath('C:/Vaults/Persisted.vault')).toBe(true)
    expect(reloaded.get().lastVaultPath).toBe('C:/vaults/persisted.vault')
  })
})

describe('设置路径解析', () => {
  it('安装版使用 userData，便携版优先使用 data 目录', () => {
    expect(resolveSettingsPath({ userDataDir: 'C:/Users/me/AppData/Roaming/app' })).toBe(
      join('C:/Users/me/AppData/Roaming/app', 'settings.json')
    )
    expect(
      resolveSettingsPath({
        userDataDir: 'C:/Users/me/AppData/Roaming/app',
        portableDir: 'D:/portable'
      })
    ).toBe(join('D:/portable', 'data', 'settings.json'))
    expect(
      resolveSettingsPath({
        userDataDir: 'C:/Users/me/AppData/Roaming/app',
        portableDir: null
      })
    ).toBe(join('C:/Users/me/AppData/Roaming/app', 'settings.json'))
  })
})
