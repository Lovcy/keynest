/**
 * LoggerService：结构化、强制脱敏的主进程日志。
 * 禁止记录密码、PIN、卡号、用户名、备注、完整 URL、payload 片段。
 * 规则见 TECHNICAL_DESIGN.md §11.3。
 */

import { appendFile, mkdir, rename, rm, stat } from 'node:fs/promises'
import type { EventEmitter } from 'node:events'
import { dirname, join } from 'node:path'

export type LogLevel = 'info' | 'warn' | 'error'

export interface SanitizedLogError {
  name: string
  code?: string
  stack?: string
}

export interface SanitizedLogEvent {
  time: string
  level: LogLevel
  event: string
  code?: string
  result?: string
  version?: string
  platform?: string
  stack?: string
  counts?: Record<string, number>
  error?: SanitizedLogError
}

export interface LogEventInput {
  event: string
  level?: LogLevel
  code?: string
  result?: string
  version?: string
  platform?: string
  stack?: string
  error?: unknown
  counts?: Record<string, number>
}

export const LOG_MAX_BYTES = 2 * 1024 * 1024
export const LOG_MAX_HISTORY_FILES = 3

export interface LoggerFileSystem {
  mkdir(path: string): Promise<void>
  stat(path: string): Promise<{ size: number }>
  appendFile(path: string, data: string): Promise<void>
  rename(from: string, to: string): Promise<void>
  rm(path: string): Promise<void>
}

export interface LoggerServiceOptions {
  filePath: string
  fs?: LoggerFileSystem
  now?: () => number
  maxFileBytes?: number
  maxHistoryFiles?: number
}

export interface LoggerStats {
  written: number
  dropped: number
  failures: number
}

const nodeFileSystem: LoggerFileSystem = {
  mkdir: async (path) => {
    await mkdir(path, { recursive: true })
  },
  stat: async (path) => {
    const info = await stat(path)
    return { size: info.size }
  },
  appendFile: async (path, data) => {
    await appendFile(path, data, { encoding: 'utf8', mode: 0o600 })
  },
  rename: async (from, to) => {
    await rename(from, to)
  },
  rm: async (path) => {
    await rm(path, { force: true })
  }
}

export class LoggerService {
  private readonly filePath: string
  private readonly fs: LoggerFileSystem
  private readonly now: () => number
  private readonly maxFileBytes: number
  private readonly maxHistoryFiles: number
  private readonly directory: string
  private readonly stats: LoggerStats = { written: 0, dropped: 0, failures: 0 }
  private queue: Promise<void> = Promise.resolve()
  private directoryReady = false

  constructor(options: LoggerServiceOptions) {
    this.filePath = options.filePath
    this.fs = options.fs ?? nodeFileSystem
    this.now = options.now ?? Date.now
    this.maxFileBytes = options.maxFileBytes ?? LOG_MAX_BYTES
    this.maxHistoryFiles = options.maxHistoryFiles ?? LOG_MAX_HISTORY_FILES
    this.directory = dirname(options.filePath)
  }

  info(event: string, fields: Omit<LogEventInput, 'event' | 'level'> = {}): void {
    this.record({ ...fields, event, level: 'info' })
  }

  warn(event: string, fields: Omit<LogEventInput, 'event' | 'level'> = {}): void {
    this.record({ ...fields, event, level: 'warn' })
  }

  error(event: string, fields: Omit<LogEventInput, 'event' | 'level'> = {}): void {
    this.record({ ...fields, event, level: 'error' })
  }

  record(input: LogEventInput): void {
    const event = sanitizeLogEvent(input, this.now)
    if (!event) {
      this.stats.dropped += 1
      return
    }

    this.queue = this.queue.then(async () => {
      try {
        await this.writeEvent(event)
        this.stats.written += 1
      } catch {
        this.stats.failures += 1
      }
    })
  }

  async flush(): Promise<void> {
    await this.queue
  }

  getStats(): LoggerStats {
    return { ...this.stats }
  }

  private async writeEvent(event: SanitizedLogEvent): Promise<void> {
    await this.ensureDirectory()
    const line = `${JSON.stringify(event)}\n`
    try {
      await this.rotateIfNeeded(Buffer.byteLength(line, 'utf8'))
    } catch {
      this.stats.failures += 1
    }
    await this.fs.appendFile(this.filePath, line)
  }

  private async ensureDirectory(): Promise<void> {
    if (this.directoryReady) return
    await this.fs.mkdir(this.directory)
    this.directoryReady = true
  }

  private async rotateIfNeeded(nextBytes: number): Promise<void> {
    let size: number
    try {
      size = (await this.fs.stat(this.filePath)).size
    } catch (error) {
      if (isMissingFile(error)) return
      throw error
    }

    if (size + nextBytes < this.maxFileBytes) return

    await this.fs.rm(`${this.filePath}.${this.maxHistoryFiles + 1}`)
    for (let index = this.maxHistoryFiles - 1; index >= 1; index -= 1) {
      try {
        await this.fs.rename(`${this.filePath}.${index}`, `${this.filePath}.${index + 1}`)
      } catch (error) {
        if (!isMissingFile(error)) throw error
      }
    }
    await this.fs.rename(this.filePath, `${this.filePath}.1`)
  }
}

function isMissingFile(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'ENOENT'
  )
}

export interface LogPathOptions {
  userDataDir: string
  portableDir?: string | null
}

export function resolveLogPath({ userDataDir, portableDir }: LogPathOptions): string {
  const base = portableDir ? join(portableDir, 'data') : userDataDir
  return join(base, 'logs', 'app.log')
}

export function attachSessionErrorLogging(events: EventEmitter, logger: LoggerService): void {
  events.on('save-error', (payload: { code: string }) => {
    logger.error('vault.save.failed', { code: payload.code })
  })
}

const SENSITIVE_KEY_PATTERN = /password|secret|token|credential|master/i
const EVENT_PATTERN = /^[a-z][a-z0-9._:-]{0,63}$/i
const CODE_PATTERN = /^[A-Za-z0-9_:-]{1,64}$/
const VERSION_PATTERN = /^[0-9A-Za-z.+_-]{1,32}$/
const RESULT_PATTERN = /^[A-Za-z0-9_:-]{1,64}$/
const ERROR_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9]{0,63}$/
const COUNT_KEY_PATTERN = /^[a-z][a-z0-9_]{0,39}$/i
const STACK_FRAME_PATTERN = /^\s+at\s/
const MAX_COUNT_KEYS = 20
const MAX_COUNT_VALUE = 1_000_000_000
const MAX_STACK_LINES = 20
const MAX_STACK_LENGTH = 4_000

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function safeString(value: unknown, pattern: RegExp): string | undefined {
  if (typeof value !== 'string') return undefined
  return pattern.test(value) ? value : undefined
}

function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERN.test(key)
}

export function sanitizeStack(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const frames = value
    .split(/\r?\n/)
    .filter((line) => STACK_FRAME_PATTERN.test(line))
    .slice(0, MAX_STACK_LINES)
  if (frames.length === 0) return undefined
  return frames.join('\n').slice(0, MAX_STACK_LENGTH)
}

function sanitizeCounts(value: unknown): Record<string, number> | undefined {
  if (!isRecord(value)) return undefined
  const counts: Record<string, number> = {}
  let keys = 0
  for (const [key, raw] of Object.entries(value)) {
    if (keys >= MAX_COUNT_KEYS) break
    if (!COUNT_KEY_PATTERN.test(key) || isSensitiveKey(key)) continue
    if (typeof raw !== 'number' || !Number.isInteger(raw)) continue
    if (raw < 0 || raw > MAX_COUNT_VALUE) continue
    counts[key] = raw
    keys += 1
  }
  return Object.keys(counts).length > 0 ? counts : undefined
}

function sanitizeError(value: unknown): SanitizedLogError | undefined {
  if (value instanceof Error) {
    const code =
      'code' in value ? safeString((value as { code?: unknown }).code, CODE_PATTERN) : undefined
    const stack = sanitizeStack(value.stack)
    const name = safeString(value.name, ERROR_NAME_PATTERN) ?? 'Error'
    return { name, ...(code ? { code } : {}), ...(stack ? { stack } : {}) }
  }

  if (!isRecord(value)) return undefined
  const name = safeString(value['name'], ERROR_NAME_PATTERN)
  const code = safeString(value['code'], CODE_PATTERN)
  const stack = sanitizeStack(value['stack'])
  if (!name && !code && !stack) return undefined
  return { name: name ?? 'Error', ...(code ? { code } : {}), ...(stack ? { stack } : {}) }
}

export function sanitizeLogEvent(
  input: unknown,
  now: () => number = Date.now
): SanitizedLogEvent | null {
  if (!isRecord(input)) return null

  const event = safeString(input['event'], EVENT_PATTERN)
  if (!event) return null

  const level: LogLevel =
    input['level'] === 'warn' || input['level'] === 'error' ? input['level'] : 'info'

  const sanitized: SanitizedLogEvent = {
    time: new Date(now()).toISOString(),
    level,
    event
  }

  const code = safeString(input['code'], CODE_PATTERN)
  if (code) sanitized.code = code
  const result = safeString(input['result'], RESULT_PATTERN)
  if (result) sanitized.result = result
  const version = safeString(input['version'], VERSION_PATTERN)
  if (version) sanitized.version = version
  const platform = safeString(input['platform'], CODE_PATTERN)
  if (platform) sanitized.platform = platform
  const stack = sanitizeStack(input['stack'])
  if (stack) sanitized.stack = stack
  const counts = sanitizeCounts(input['counts'])
  if (counts) sanitized.counts = counts
  const error = sanitizeError(input['error'])
  if (error) sanitized.error = error

  return sanitized
}
