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
        theme: 'auto',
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

  it('深色主题按原值加载，非法主题只回退该字段', async () => {
    await fs.writeFile(
      filePath,
      JSON.stringify({
        settingsVersion: 2,
        theme: 'dark',
        homeViewMode: 'grid',
        openLastVaultOnStart: false
      })
    )
    const service = createService()
    const settings = await service.load()
    expect(settings.theme).toBe('dark')
    expect(settings.homeViewMode).toBe('grid')
    expect(settings.openLastVaultOnStart).toBe(false)

    await fs.writeFile(
      filePath,
      JSON.stringify({
        settingsVersion: 2,
        theme: 'auto',
        homeViewMode: 'table',
        openLastVaultOnStart: false
      })
    )
    const fallback = await createService().load()
    expect(fallback.theme).toBe('system')
    expect(fallback.homeViewMode).toBe('list')
    expect(fallback.openLastVaultOnStart).toBe(false)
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
      'closeToTray',
      'homeViewMode',
      'lastVaultPath',
      'openLastVaultOnStart',
      'recentVaults',
      'settingsVersion',
      'theme',
      'vaultLibrary'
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

describe('密码库清单', () => {
  it('登记后按最近打开时间倒序，并保留别名', async () => {
    const service = createService()
    await service.load()

    await service.addVaultEntry('C:/vaults/a.vault', '工作')
    await service.addVaultEntry('C:/vaults/b.vault')
    await service.recordRecentVault('C:/vaults/a.vault')

    const library = service.getVaultLibrary()
    expect(library.map((entry) => entry.path)).toEqual(['C:/vaults/a.vault', 'C:/vaults/b.vault'])
    expect(library[0]?.alias).toBe('工作')
    expect(library[1]?.alias).toBeNull()
    expect(library[1]?.lastOpenedAt).toBeNull()
  })

  it('登记已存在的路径只更新别名与最近打开时间', async () => {
    const service = createService()
    await service.load()
    await service.addVaultEntry('C:/vaults/a.vault', '旧名')
    await service.addVaultEntry('C:/vaults/a.vault', '新名')

    const library = service.getVaultLibrary()
    expect(library).toHaveLength(1)
    expect(library[0]?.alias).toBe('新名')
    expect(library[0]?.addedAt).toBe(NOW.toISOString())
  })

  it('路径大小写不同视为同一条', async () => {
    const service = createService()
    await service.load()
    await service.addVaultEntry('C:/vaults/a.vault')
    await service.addVaultEntry('c:/VAULTS/A.vault', '工作')

    expect(service.getVaultLibrary()).toHaveLength(1)
    expect(service.getVaultLibrary()[0]?.alias).toBe('工作')
  })

  it('超过上限时拒绝登记且不改变清单', async () => {
    const service = createService()
    await service.load()
    for (let index = 0; index < 50; index += 1) {
      await service.addVaultEntry(`C:/vaults/${index}.vault`)
    }

    await expect(service.addVaultEntry('C:/vaults/overflow.vault')).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
    expect(service.getVaultLibrary()).toHaveLength(50)
  })

  it('移除是幂等的且不删除磁盘文件', async () => {
    const service = createService()
    await service.load()
    await service.addVaultEntry('C:/vaults/a.vault')
    await service.addVaultEntry('C:/vaults/b.vault')

    expect(await service.removeVaultEntry('c:/VAULTS/A.vault')).toHaveLength(1)
    expect(await service.removeVaultEntry('C:/vaults/missing.vault')).toHaveLength(1)
    expect(service.getVaultLibrary()[0]?.path).toBe('C:/vaults/b.vault')
  })

  it('重命名不要求解锁，路径不存在时返回 E_INVALID_INPUT', async () => {
    const service = createService()
    await service.load()
    await service.addVaultEntry('C:/vaults/a.vault')

    const renamed = await service.renameVaultEntry('C:/vaults/a.vault', '工作')
    expect(renamed[0]?.alias).toBe('工作')

    await expect(service.renameVaultEntry('C:/vaults/missing.vault', 'x')).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
  })

  it('持久化后可被新实例读取，且不含敏感内容', async () => {
    const service = createService()
    await service.load()
    await service.addVaultEntry('C:/vaults/a.vault', '工作')
    await service.recordRecentVault('C:/vaults/a.vault')

    const reloaded = createService()
    await reloaded.load()
    expect(reloaded.getVaultLibrary()).toHaveLength(1)
    expect(reloaded.getVaultLibrary()[0]?.alias).toBe('工作')

    const text = await fs.readFile(filePath, 'utf8')
    expect(text).not.toMatch(/password|secret|credential|master/i)
  })

  it('单条损坏只丢弃该条，其余条目保留', async () => {
    await fs.writeFile(
      filePath,
      JSON.stringify({
        vaultLibrary: [
          {
            path: 'C:/vaults/good.vault',
            alias: '工作',
            addedAt: '2026-12-28T10:00:00.000Z',
            lastOpenedAt: null
          },
          { alias: '缺少路径', addedAt: '2026-12-28T10:00:00.000Z', lastOpenedAt: null },
          '不是对象',
          {
            path: 'C:/vaults/bad-alias.vault',
            alias: 'a'.repeat(65),
            addedAt: 123,
            lastOpenedAt: 'x'
          }
        ]
      })
    )

    const service = createService()
    await service.load()
    const library = service.getVaultLibrary()

    expect(library).toHaveLength(2)
    expect(library.find((entry) => entry.path === 'C:/vaults/bad-alias.vault')?.alias).toBeNull()
    expect(
      library.find((entry) => entry.path === 'C:/vaults/bad-alias.vault')?.lastOpenedAt
    ).toBeNull()
  })

  it('清单字段缺失时按空处理且不重置既有偏好', async () => {
    await fs.writeFile(
      filePath,
      JSON.stringify({ settingsVersion: 2, openLastVaultOnStart: false, theme: 'light' })
    )

    const service = createService()
    const settings = await service.load()
    expect(settings.vaultLibrary).toEqual([])
    expect(settings.openLastVaultOnStart).toBe(false)
    expect(settings.theme).toBe('light')
  })

  it('路径重复时保留最近打开时间较新的一条', async () => {
    await fs.writeFile(
      filePath,
      JSON.stringify({
        vaultLibrary: [
          {
            path: 'C:/vaults/a.vault',
            alias: '旧',
            addedAt: '2026-12-01T00:00:00.000Z',
            lastOpenedAt: '2026-12-01T00:00:00.000Z'
          },
          {
            path: 'c:/VAULTS/A.vault',
            alias: '新',
            addedAt: '2026-12-02T00:00:00.000Z',
            lastOpenedAt: '2026-12-02T00:00:00.000Z'
          }
        ]
      })
    )

    const service = createService()
    await service.load()
    const library = service.getVaultLibrary()
    expect(library).toHaveLength(1)
    expect(library[0]?.alias).toBe('新')
  })

  it('isKnownVaultPath 覆盖清单、最近列表与上次路径', async () => {
    const service = createService()
    await service.load()
    await service.addVaultEntry('C:/vaults/library.vault')
    await service.recordRecentVault('C:/vaults/recent.vault')

    expect(service.isKnownVaultPath('C:/VAULTS/LIBRARY.VAULT')).toBe(true)
    expect(service.isKnownVaultPath('C:/vaults/recent.vault')).toBe(true)
    expect(service.isKnownVaultPath('C:/vaults/unknown.vault')).toBe(false)
  })
})

describe('closeToTray 容错', () => {
  it('旧文件缺少该字段时回退为 true，其余字段保持原值', async () => {
    await fs.writeFile(
      filePath,
      JSON.stringify({
        settingsVersion: 2,
        theme: 'light',
        openLastVaultOnStart: false,
        autoBackupEnabled: false
      })
    )

    const settings = await createService().load()
    expect(settings.closeToTray).toBe(true)
    expect(settings.theme).toBe('light')
    expect(settings.openLastVaultOnStart).toBe(false)
    expect(settings.autoBackupEnabled).toBe(false)
  })

  it('显式 false 被保留', async () => {
    await fs.writeFile(filePath, JSON.stringify({ closeToTray: false }))

    const settings = await createService().load()
    expect(settings.closeToTray).toBe(false)
  })

  it('类型错误时只回退该字段，不隔离整个文件', async () => {
    await fs.writeFile(
      filePath,
      JSON.stringify({ theme: 'light', closeToTray: 'yes', autoBackupEnabled: false })
    )

    const service = createService()
    const settings = await service.load()
    expect(settings.closeToTray).toBe(true)
    expect(settings.theme).toBe('light')
    expect(settings.autoBackupEnabled).toBe(false)
    await expect(fs.stat(filePath)).resolves.toBeDefined()
  })

  it('null 回退为 true', async () => {
    await fs.writeFile(filePath, JSON.stringify({ closeToTray: null }))

    expect((await createService().load()).closeToTray).toBe(true)
  })

  it('update 后重新加载仍为 false', async () => {
    const service = createService()
    await service.load()
    await service.update({ closeToTray: false })

    expect((await createService().load()).closeToTray).toBe(false)
  })

  it('含未知字段的 settings.json 不会被判定为损坏', async () => {
    // 降级兼容：旧版本读到新版本写入的字段时，未知字段应被忽略而非隔离文件。
    await fs.writeFile(
      filePath,
      JSON.stringify({
        theme: 'light',
        closeToTray: false,
        futureField: { nested: true }
      })
    )

    const settings = await createService().load()
    expect(settings.closeToTray).toBe(false)
    expect(settings.theme).toBe('light')
    await expect(fs.stat(filePath)).resolves.toBeDefined()
  })
})
