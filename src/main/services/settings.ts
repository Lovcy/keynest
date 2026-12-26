import { promises as fs } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  DEFAULT_APP_SETTINGS,
  RECENT_VAULTS_LIMIT,
  SETTINGS_FILE_NAME,
  SETTINGS_MAX_BYTES
} from '@shared/constants'
import {
  appSettingsFieldSchemas,
  settingsVaultPathSchema,
  type SettingsPatch
} from '@shared/schemas/settings'
import type { AppSettings } from '@shared/types/settings'
import { VaultError } from './errors'

const SETTINGS_FIELDS = [
  'theme',
  'openLastVaultOnStart',
  'lastVaultPath',
  'recentVaults',
  'windowBounds',
  'backupReminderEnabled',
  'autoBackupEnabled'
] as const

const SETTINGS_VERSION = 2

export interface SettingsServiceOptions {
  filePath: string
  now?: () => Date
}

export function resolveSettingsPath(input: {
  userDataDir: string
  portableDir?: string | null
}): string {
  if (input.portableDir) return join(input.portableDir, 'data', SETTINGS_FILE_NAME)
  return join(input.userDataDir, SETTINGS_FILE_NAME)
}

function pathKey(path: string): string {
  const normalized = path.replace(/\\/g, '/')
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized
}

function normalizeRecentVaults(paths: readonly string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const path of paths) {
    const key = pathKey(path)
    if (seen.has(key)) continue
    seen.add(key)
    result.push(path)
    if (result.length === RECENT_VAULTS_LIMIT) break
  }
  return result
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** settings.json 的读取、逐字段容错、损坏隔离与原子保存；只包含非敏感应用设置。 */
export class SettingsService {
  private readonly filePath: string
  private readonly now: () => Date
  private settings: AppSettings = {
    ...DEFAULT_APP_SETTINGS,
    recentVaults: []
  }

  constructor(options: SettingsServiceOptions) {
    this.filePath = options.filePath
    this.now = options.now ?? (() => new Date())
  }

  async load(): Promise<AppSettings> {
    let text: string
    try {
      text = await fs.readFile(this.filePath, 'utf8')
    } catch {
      return this.get()
    }

    if (Buffer.byteLength(text, 'utf8') > SETTINGS_MAX_BYTES) {
      await this.isolateCorruptFile()
      return this.get()
    }

    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch {
      await this.isolateCorruptFile()
      return this.get()
    }

    if (!isRecord(raw)) {
      await this.isolateCorruptFile()
      return this.get()
    }

    const recovered = this.recoverSettings(raw)
    if (recovered.version < SETTINGS_VERSION) {
      recovered.settings.openLastVaultOnStart = true
      try {
        await this.persist(recovered.settings)
      } catch {
        // 迁移写盘失败不阻止启动；下次启动会重试。
      }
    }
    this.settings = recovered.settings
    return this.get()
  }

  get(): AppSettings {
    const settings: AppSettings = {
      ...this.settings,
      recentVaults: [...this.settings.recentVaults]
    }
    if (this.settings.windowBounds) settings.windowBounds = { ...this.settings.windowBounds }
    return settings
  }

  getLastVaultPath(): string | null {
    return this.settings.lastVaultPath
  }

  isRecentVaultPath(path: string): boolean {
    const key = pathKey(path)
    return (
      (this.settings.lastVaultPath !== null && pathKey(this.settings.lastVaultPath) === key) ||
      this.settings.recentVaults.some((entry) => pathKey(entry) === key)
    )
  }

  async update(patch: SettingsPatch): Promise<AppSettings> {
    const next: AppSettings = {
      ...this.settings,
      recentVaults: [...this.settings.recentVaults],
      ...patch
    }
    await this.persist(next)
    this.settings = next
    return this.get()
  }

  async recordRecentVault(path: string): Promise<void> {
    const key = pathKey(path)
    const recentVaults = normalizeRecentVaults([
      path,
      ...this.settings.recentVaults.filter((entry) => pathKey(entry) !== key)
    ])
    const next: AppSettings = { ...this.settings, lastVaultPath: path, recentVaults }
    this.settings = next
    try {
      await this.persist(next)
    } catch {
      // 最近列表写入失败不阻止已成功的创建/打开；本次运行仍保留内存记录。
    }
  }

  async forgetRecentVault(path: string): Promise<AppSettings> {
    const key = pathKey(path)
    if (!this.settings.recentVaults.some((entry) => pathKey(entry) === key)) return this.get()

    const next: AppSettings = {
      ...this.settings,
      recentVaults: this.settings.recentVaults.filter((entry) => pathKey(entry) !== key),
      lastVaultPath:
        this.settings.lastVaultPath && pathKey(this.settings.lastVaultPath) === key
          ? null
          : this.settings.lastVaultPath
    }
    await this.persist(next)
    this.settings = next
    return this.get()
  }

  private recoverSettings(raw: Record<string, unknown>): {
    settings: AppSettings
    version: number
  } {
    const result: AppSettings = {
      ...DEFAULT_APP_SETTINGS,
      recentVaults: []
    }

    for (const field of SETTINGS_FIELDS) {
      if (!(field in raw)) continue
      if (field === 'recentVaults') {
        const candidates = Array.isArray(raw.recentVaults) ? raw.recentVaults : []
        const paths = candidates.flatMap((value) => {
          const parsed = settingsVaultPathSchema.safeParse(value)
          return parsed.success ? [parsed.data] : []
        })
        result.recentVaults = normalizeRecentVaults(paths)
        continue
      }
      const parsed = appSettingsFieldSchemas[field].safeParse(raw[field])
      if (!parsed.success) continue
      ;(result as unknown as Record<string, unknown>)[field] = parsed.data
    }

    const rawVersion = raw.settingsVersion
    const version =
      typeof rawVersion === 'number' && Number.isInteger(rawVersion) && rawVersion >= 0
        ? rawVersion
        : 0
    return { settings: result, version }
  }

  private async persist(settings: AppSettings): Promise<void> {
    const directory = dirname(this.filePath)
    const tempPath = `${this.filePath}.tmp-${process.pid}-${Date.now()}`
    let handle: Awaited<ReturnType<typeof fs.open>> | null = null
    try {
      await fs.mkdir(directory, { recursive: true })
      handle = await fs.open(tempPath, 'w', 0o600)
      await handle.writeFile(
        `${JSON.stringify({ settingsVersion: SETTINGS_VERSION, ...settings })}\n`,
        'utf8'
      )
      await handle.sync()
      await handle.close()
      handle = null
      await fs.rename(tempPath, this.filePath)
    } catch {
      if (handle) await handle.close().catch(() => undefined)
      await fs.rm(tempPath, { force: true }).catch(() => undefined)
      throw new VaultError('E_SAVE_FAILED')
    }
  }

  private async isolateCorruptFile(): Promise<void> {
    const stamp = this.timestampForFileName(this.now())
    try {
      await fs.rename(this.filePath, `${this.filePath}.corrupt-${stamp}`)
    } catch {
      // 隔离失败时仍使用默认设置启动，不覆盖无法读取的文件。
    }
  }

  private timestampForFileName(date: Date): string {
    const pad = (value: number, length = 2): string => String(value).padStart(length, '0')
    return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${pad(
      date.getHours()
    )}${pad(date.getMinutes())}${pad(date.getSeconds())}${pad(date.getMilliseconds(), 3)}`
  }
}
