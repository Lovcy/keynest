import { createHash } from 'node:crypto'
import type { ClipboardClearedEvent, CopyKind, CopyResult } from '@shared/types/ipc'
import type { ClipboardClearSeconds } from '@shared/types/vault'
import { VaultError } from './errors'

export interface ClipboardAdapter {
  readText(): Promise<string>
  writeText(value: string): Promise<void>
}

export interface ClipboardTimers {
  setTimeout(callback: () => void, delayMs: number): unknown
  clearTimeout(handle: unknown): void
}

export interface ClipboardServiceOptions {
  adapter: ClipboardAdapter
  timers?: ClipboardTimers
  hash?: (value: string) => string
  now?: () => number
}

interface OwnedClipboard {
  kind: CopyKind
  hash: string
  timer: unknown | null
}

const defaultTimers: ClipboardTimers = {
  setTimeout: (callback, delayMs) => {
    const handle = setTimeout(callback, delayMs)
    if (typeof handle.unref === 'function') handle.unref()
    return handle
  },
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>)
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

/**
 * 只记录本应用最近一次写入内容的哈希；清除前重新读取剪贴板，
 * 内容已被用户替换时不清除、不通知。
 */
export class ClipboardService {
  private readonly adapter: ClipboardAdapter
  private readonly timers: ClipboardTimers
  private readonly hash: (value: string) => string
  private readonly now: () => number
  private owned: OwnedClipboard | null = null
  private clearedListener: ((event: ClipboardClearedEvent) => void) | null = null

  constructor(options: ClipboardServiceOptions) {
    this.adapter = options.adapter
    this.timers = options.timers ?? defaultTimers
    this.hash = options.hash ?? sha256
    this.now = options.now ?? Date.now
  }

  setClearedListener(listener: (event: ClipboardClearedEvent) => void): void {
    this.clearedListener = listener
  }

  async copy(
    value: string,
    kind: CopyKind,
    clearSeconds: ClipboardClearSeconds
  ): Promise<CopyResult> {
    try {
      await this.adapter.writeText(value)
    } catch {
      throw new VaultError('E_CLIPBOARD_FAILED')
    }

    this.cancelTimer()
    const owned: OwnedClipboard = { kind, hash: this.hash(value), timer: null }
    this.owned = owned

    if (clearSeconds <= 0) return { clearAt: null }

    const delayMs = clearSeconds * 1000
    owned.timer = this.timers.setTimeout(() => {
      owned.timer = null
      if (this.owned === owned) void this.clearOwned()
    }, delayMs)
    return { clearAt: this.now() + delayMs }
  }

  async clearIfOwned(): Promise<ClipboardClearedEvent | null> {
    return this.clearOwned()
  }

  async dispose(): Promise<ClipboardClearedEvent | null> {
    return this.clearOwned()
  }

  private cancelTimer(): void {
    const owned = this.owned
    if (owned && owned.timer !== null) {
      this.timers.clearTimeout(owned.timer)
      owned.timer = null
    }
  }

  private async clearOwned(): Promise<ClipboardClearedEvent | null> {
    const owned = this.owned
    if (!owned) return null

    this.cancelTimer()

    let current: string
    try {
      current = await this.adapter.readText()
    } catch {
      this.owned = null
      return this.emit({ kind: owned.kind, cleared: false })
    }

    if (this.hash(current) !== owned.hash) {
      this.owned = null
      return null
    }

    try {
      await this.adapter.writeText('')
    } catch {
      this.owned = null
      return this.emit({ kind: owned.kind, cleared: false })
    }

    this.owned = null
    return this.emit({ kind: owned.kind, cleared: true })
  }

  private emit(event: ClipboardClearedEvent): ClipboardClearedEvent {
    this.clearedListener?.(event)
    return event
  }
}
