import { promises as fs } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  DEFAULT_APP_SETTINGS,
  RECENT_VAULTS_LIMIT,
  SETTINGS_FILE_NAME,
  SETTINGS_MAX_BYTES,
  VAULT_LIBRARY_LIMIT
} from '@shared/constants'
import {
  appSettingsFieldSchemas,
  settingsVaultPathSchema,
  vaultLibraryEntrySchema,
  type SettingsPatch
} from '@shared/schemas/settings'
import type { AppSettings, VaultLibraryEntry } from '@shared/types/settings'
import { VaultError } from './errors'

const SETTINGS_FIELDS = [
  'theme',
  'homeViewMode',
  'openLastVaultOnStart',
  'lastVaultPath',
  'recentVaults',
  'vaultLibrary',
  'windowBounds',
  'backupReminderEnabled',
  'autoBackupEnabled',
  'closeToTray'
] as const

const SETTINGS_VERSION = 2

/** 清单条目时间戳损坏时的兜底值；不使用当前时间，保证恢复结果可复现。 */
const FALLBACK_TIMESTAMP = new Date(0).toISOString()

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

function openedAtRank(entry: VaultLibraryEntry): number {
  if (!entry.lastOpenedAt) return Number.NEGATIVE_INFINITY
  const parsed = Date.parse(entry.lastOpenedAt)
  return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed
}

/**
 * 清单归一：按路径去重（保留最近打开时间较新的一条）、按最近打开时间倒序、截断到上限。
 * 只处理已经通过 schema 校验的条目。
 */
function normalizeVaultLibrary(entries: readonly VaultLibraryEntry[]): VaultLibraryEntry[] {
  const byPath = new Map<string, VaultLibraryEntry>()
  for (const entry of entries) {
    const key = pathKey(entry.path)
    const existing = byPath.get(key)
    if (!existing || openedAtRank(entry) > openedAtRank(existing)) {
      byPath.set(key, entry)
    }
  }

  return [...byPath.values()]
    .sort((left, right) => openedAtRank(right) - openedAtRank(left))
    .slice(0, VAULT_LIBRARY_LIMIT)
    .map((entry) => ({ ...entry }))
}

/** 时间戳必须是可解析的日期字符串；否则视为损坏。 */
function parseTimestamp(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0) return null
  return Number.isNaN(Date.parse(value)) ? null : value
}

/** 逐条容错恢复清单：单条损坏只丢弃该条，不影响其余条目。 */
function recoverVaultLibrary(raw: unknown): VaultLibraryEntry[] {
  if (!Array.isArray(raw)) return []

  const entries: VaultLibraryEntry[] = []
  for (const candidate of raw) {
    if (!isRecord(candidate)) continue

    const path = settingsVaultPathSchema.safeParse(candidate['path'])
    if (!path.success) continue

    const alias = vaultLibraryEntrySchema.shape.alias.safeParse(candidate['alias'])

    entries.push({
      path: path.data,
      alias: alias.success ? alias.data : null,
      addedAt: parseTimestamp(candidate['addedAt']) ?? FALLBACK_TIMESTAMP,
      lastOpenedAt: parseTimestamp(candidate['lastOpenedAt'])
    })
  }

  return normalizeVaultLibrary(entries)
}

/** settings.json 的读取、逐字段容错、损坏隔离与原子保存；只包含非敏感应用设置。 */
export class SettingsService {
  private readonly filePath: string
  private readonly now: () => Date
  private settings: AppSettings = {
    ...DEFAULT_APP_SETTINGS,
    recentVaults: [],
    vaultLibrary: []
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
      recentVaults: [...this.settings.recentVaults],
      vaultLibrary: this.settings.vaultLibrary.map((entry) => ({ ...entry }))
    }
    if (this.settings.windowBounds) settings.windowBounds = { ...this.settings.windowBounds }
    return settings
  }

  getLastVaultPath(): string | null {
    return this.settings.lastVaultPath
  }

  /** 当前密码库清单；按最近打开时间倒序，只含非敏感元数据。 */
  getVaultLibrary(): VaultLibraryEntry[] {
    return this.settings.vaultLibrary.map((entry) => ({ ...entry }))
  }

  /** 路径是否命中已知密码库（清单、最近列表或上次打开的库）。 */
  isKnownVaultPath(path: string): boolean {
    const key = pathKey(path)
    if (this.settings.lastVaultPath && pathKey(this.settings.lastVaultPath) === key) return true
    if (this.settings.recentVaults.some((entry) => pathKey(entry) === key)) return true
    return this.settings.vaultLibrary.some((entry) => pathKey(entry.path) === key)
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
      vaultLibrary: this.settings.vaultLibrary.map((entry) => ({ ...entry })),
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
    const next: AppSettings = {
      ...this.settings,
      lastVaultPath: path,
      recentVaults,
      vaultLibrary: this.upsertLibraryEntry(path, undefined, true)
    }
    this.settings = next
    try {
      await this.persist(next)
    } catch {
      // 最近列表写入失败不阻止已成功的创建/打开；本次运行仍保留内存记录。
    }
  }

  /** 登记密码库；已存在时只更新别名，不改变加入时间。 */
  async addVaultEntry(path: string, alias?: string): Promise<VaultLibraryEntry[]> {
    const key = pathKey(path)
    const exists = this.settings.vaultLibrary.some((entry) => pathKey(entry.path) === key)
    if (!exists && this.settings.vaultLibrary.length >= VAULT_LIBRARY_LIMIT) {
      throw new VaultError('E_INVALID_INPUT')
    }

    const next: AppSettings = {
      ...this.settings,
      vaultLibrary: this.upsertLibraryEntry(path, alias, false)
    }
    await this.persist(next)
    this.settings = next
    return this.getVaultLibrary()
  }

  /** 从清单移除；路径不存在时幂等返回当前清单，不删除磁盘文件。 */
  async removeVaultEntry(path: string): Promise<VaultLibraryEntry[]> {
    const key = pathKey(path)
    if (!this.settings.vaultLibrary.some((entry) => pathKey(entry.path) === key)) {
      return this.getVaultLibrary()
    }

    const next: AppSettings = {
      ...this.settings,
      vaultLibrary: this.settings.vaultLibrary.filter((entry) => pathKey(entry.path) !== key)
    }
    await this.persist(next)
    this.settings = next
    return this.getVaultLibrary()
  }

  /** 修改本地别名；不要求解锁，不改变磁盘文件。 */
  async renameVaultEntry(path: string, alias: string): Promise<VaultLibraryEntry[]> {
    const key = pathKey(path)
    if (!this.settings.vaultLibrary.some((entry) => pathKey(entry.path) === key)) {
      throw new VaultError('E_INVALID_INPUT')
    }

    const next: AppSettings = {
      ...this.settings,
      vaultLibrary: normalizeVaultLibrary(
        this.settings.vaultLibrary.map((entry) =>
          pathKey(entry.path) === key ? { ...entry, alias } : entry
        )
      )
    }
    await this.persist(next)
    this.settings = next
    return this.getVaultLibrary()
  }

  /**
   * 把路径写入清单：不存在则新建，存在则更新。
   * `markOpened` 为真时刷新 `lastOpenedAt`（打开密码库）；
   * 为假时新条目保持 `lastOpenedAt: null`（仅登记，尚未打开）。
   * `alias` 只在显式传入时覆盖。
   */
  private upsertLibraryEntry(
    path: string,
    alias: string | undefined,
    markOpened: boolean
  ): VaultLibraryEntry[] {
    const now = this.now().toISOString()
    const key = pathKey(path)
    const existing = this.settings.vaultLibrary.find((entry) => pathKey(entry.path) === key)

    const entries = existing
      ? this.settings.vaultLibrary.map((entry) =>
          pathKey(entry.path) === key
            ? {
                ...entry,
                alias: alias === undefined ? entry.alias : alias,
                lastOpenedAt: markOpened ? now : entry.lastOpenedAt
              }
            : entry
        )
      : [
          ...this.settings.vaultLibrary,
          {
            path,
            alias: alias ?? null,
            addedAt: now,
            lastOpenedAt: markOpened ? now : null
          }
        ]

    return normalizeVaultLibrary(entries)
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
      recentVaults: [],
      vaultLibrary: []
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
      if (field === 'vaultLibrary') {
        result.vaultLibrary = recoverVaultLibrary(raw.vaultLibrary)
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
