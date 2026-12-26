import { EventEmitter } from 'node:events'
import { timingSafeEqual } from 'node:crypto'
import type { ErrorCode } from '@shared/error-codes'
import type { MigrationMeta } from '@shared/migrations'
import type { AutoLockMinutes, ClipboardClearSeconds, VaultPayload } from '@shared/types/vault'
import { createSafetyBackup, refreshFallbackBackup } from './backups'
import type { KdfOptions, VaultHeader } from './crypto'
import { VaultError } from './errors'
import { acquireVaultLock, releaseVaultLock, type VaultLockHandle } from './file-lock'
import {
  createVaultFile,
  openVaultHeader,
  rekeyVaultFile,
  saveVaultFile,
  unlockVaultFile,
  type DiscoveredVault,
  type VaultFileSnapshot
} from './vault-file'

export type SessionStatus = 'boot' | 'welcome' | 'locked' | 'unlocked'

export interface SessionSnapshot {
  status: SessionStatus
  filePath: string | null
  vaultName: string | null
  lockReason: string | null
}

export interface SessionOptions {
  appVersion: string
  kdf?: Partial<KdfOptions>
  autoLockCheckIntervalMs?: number
  lockWaitMs?: number
  passwordChangeLockDelayMs?: number
}

export const SESSION_EVENTS = {
  locked: 'locked',
  lockPending: 'lock-pending',
  saveError: 'save-error'
} as const

export interface SessionEvents {
  locked: [{ reason: string }]
  'lock-pending': [{ deadline: number }]
  'save-error': [{ code: ErrorCode }]
}

interface SessionEventEmitter extends EventEmitter {
  on<K extends keyof SessionEvents>(event: K, listener: (...args: SessionEvents[K]) => void): this
  emit<K extends keyof SessionEvents>(event: K, ...args: SessionEvents[K]): boolean
}

export interface CreateVaultSessionInput {
  path: string
  name: string
  password: string
  autoLockMinutes: AutoLockMinutes
}

export interface CreateVaultSessionResult {
  payload: VaultPayload
  meta: VaultPayload['vault']
}

export class SessionService {
  readonly events = new EventEmitter() as SessionEventEmitter

  private readonly appVersion: string
  private readonly kdf?: Partial<KdfOptions>
  private readonly autoLockCheckIntervalMs: number
  private readonly lockWaitMs: number
  private readonly passwordChangeLockDelayMs: number

  private status: SessionStatus = 'boot'
  private filePath: string | null = null
  private vaultName: string | null = null
  private lockReason: string | null = null
  private payload: VaultPayload | null = null
  private dek: Buffer | null = null
  private header: VaultHeader | null = null
  private snapshot: VaultFileSnapshot | null = null
  private autoLockMinutes: AutoLockMinutes = 0
  private lastActivityAt = 0
  private checkTimer: NodeJS.Timeout | null = null
  private lockWaitTimer: NodeJS.Timeout | null = null
  private passwordChangeLockTimer: NodeJS.Timeout | null = null
  private awaitingLockAck = false
  private saveChain: Promise<unknown> = Promise.resolve()
  private fallbackBackupAttempted = false
  private vaultLock: VaultLockHandle | null = null

  constructor(options: SessionOptions) {
    this.appVersion = options.appVersion
    this.kdf = options.kdf
    this.autoLockCheckIntervalMs = options.autoLockCheckIntervalMs ?? 10_000
    this.lockWaitMs = options.lockWaitMs ?? 2_000
    this.passwordChangeLockDelayMs = options.passwordChangeLockDelayMs ?? 1_000
  }

  bootstrap(): SessionSnapshot {
    if (this.status === 'boot') this.status = 'welcome'
    return this.getSession()
  }

  getSession(): SessionSnapshot {
    return {
      status: this.status,
      filePath: this.filePath,
      vaultName: this.vaultName,
      lockReason: this.lockReason
    }
  }

  getClipboardClearSeconds(): ClipboardClearSeconds {
    if (this.status !== 'unlocked' || !this.payload) return 0
    return this.payload.vault.settings.clipboardClearSeconds
  }

  /** 只读访问当前解锁态 payload；锁定或未解锁时返回 null。 */
  getUnlockedPayload(): VaultPayload | null {
    return this.status === 'unlocked' ? this.payload : null
  }

  getVaultId(): string | null {
    if (this.status !== 'unlocked' || !this.header) return null
    return this.header.vaultId
  }

  matchesDek(dek: Buffer): boolean {
    if (this.status !== 'unlocked' || !this.dek) return false
    if (dek.length !== this.dek.length) return false
    return timingSafeEqual(dek, this.dek)
  }

  async create(input: CreateVaultSessionInput): Promise<CreateVaultSessionResult> {
    if (this.status !== 'welcome' && this.status !== 'boot') {
      throw new VaultError('E_INVALID_INPUT')
    }
    this.status = 'welcome'

    await this.acquireSessionLock(input.path)
    try {
      const unlocked = await createVaultFile({
        path: input.path,
        name: input.name,
        password: input.password,
        autoLockMinutes: input.autoLockMinutes,
        appVersion: this.appVersion,
        kdf: this.kdf
      })

      this.applyUnlocked(input.path, unlocked)
      await this.refreshFallbackBackupOnce()
      return { payload: unlocked.payload, meta: unlocked.payload.vault }
    } catch (error) {
      await this.releaseSessionLock()
      throw error
    }
  }

  async open(filePath: string): Promise<{ locked: true; filePath: string }> {
    if (this.status === 'unlocked') throw new VaultError('E_INVALID_INPUT')

    const discovered = await openVaultHeader(filePath)
    this.clearSensitive()
    this.cancelPasswordChangeLock()
    this.lockReason = null
    this.filePath = filePath
    this.vaultName = null
    this.header = discovered.header
    this.snapshot = discovered.snapshot
    this.autoLockMinutes = 0
    this.status = 'locked'
    this.fallbackBackupAttempted = false
    return { locked: true, filePath }
  }

  async unlock(password: string): Promise<{ payload: VaultPayload; migration: MigrationMeta }> {
    if (this.status !== 'locked' || !this.filePath || !this.header || !this.snapshot) {
      throw new VaultError('E_LOCKED')
    }

    const expected: DiscoveredVault = { header: this.header, snapshot: this.snapshot }
    await this.acquireSessionLock(this.filePath)
    try {
      const unlocked = await unlockVaultFile(this.filePath, password, expected)
      this.applyUnlocked(this.filePath, unlocked)
      await this.refreshFallbackBackupOnce()
      return { payload: unlocked.payload, migration: unlocked.migration }
    } catch (error) {
      await this.releaseSessionLock()
      throw error
    }
  }

  /**
   * 恢复备份后以备份密码重新解锁：文件已被替换，不做外部修改检测。
   * 失败时保持当前会话状态，由调用方回滚文件。
   */
  async reloadAfterRestore(password: string): Promise<VaultPayload> {
    if (this.status !== 'unlocked' || !this.filePath) {
      throw new VaultError('E_LOCKED')
    }

    const filePath = this.filePath
    const unlocked = await unlockVaultFile(filePath, password, undefined, { migrate: false })
    this.applyUnlocked(filePath, unlocked)
    return unlocked.payload
  }

  async changePassword(oldPassword: string, newPassword: string): Promise<void> {
    if (
      this.status !== 'unlocked' ||
      !this.filePath ||
      !this.header ||
      !this.snapshot ||
      !this.payload ||
      !this.dek
    ) {
      throw new VaultError('E_LOCKED')
    }
    if (newPassword.length < 8) throw new VaultError('E_INVALID_INPUT')

    const verified = await unlockVaultFile(
      this.filePath,
      oldPassword,
      { header: this.header, snapshot: this.snapshot },
      { migrate: false }
    )
    let matches: boolean
    try {
      matches = verified.dek.length === this.dek.length && timingSafeEqual(verified.dek, this.dek)
    } finally {
      verified.dek.fill(0)
    }
    if (!matches) throw new VaultError('E_BAD_PASSWORD_OR_CORRUPT')

    await createSafetyBackup(this.filePath, 'pre-rekey')
    const rekeyed = await rekeyVaultFile({
      path: this.filePath,
      payload: this.payload,
      dek: this.dek,
      header: this.header,
      snapshot: this.snapshot,
      newPassword,
      appVersion: this.appVersion,
      kdf: this.kdf
    })
    this.header = rekeyed.header
    this.snapshot = rekeyed.snapshot
    this.schedulePasswordChangeLock()
  }

  async save(payload: VaultPayload): Promise<{ savedAt: string; revision: number }> {
    const task = this.saveChain.then(() => this.performSave(payload))
    this.saveChain = task.then(
      () => undefined,
      () => undefined
    )
    return task
  }

  async lock(reason = 'manual'): Promise<void> {
    if (this.status === 'unlocked') this.performLock(reason)
    await this.releaseSessionLock()
  }

  async close(): Promise<void> {
    await this.releaseSessionLock()
    this.clearSensitive()
    this.cancelPasswordChangeLock()
    this.lockReason = null
    this.filePath = null
    this.vaultName = null
    this.header = null
    this.snapshot = null
    this.autoLockMinutes = 0
    this.status = 'welcome'
  }

  touch(): void {
    if (this.status === 'unlocked') {
      this.lastActivityAt = Date.now()
    }
  }

  async dispose(): Promise<void> {
    this.stopAutoLock()
    this.clearLockWait()
    this.cancelPasswordChangeLock()
    await this.releaseSessionLock()
    this.clearSensitive()
  }

  private async acquireSessionLock(path: string): Promise<void> {
    await this.releaseSessionLock()
    this.vaultLock = await acquireVaultLock(path)
  }

  private async releaseSessionLock(): Promise<void> {
    const handle = this.vaultLock
    if (!handle) return
    this.vaultLock = null
    await releaseVaultLock(handle)
  }

  private async refreshFallbackBackupOnce(): Promise<void> {
    if (this.fallbackBackupAttempted || !this.filePath) return
    this.fallbackBackupAttempted = true
    try {
      await refreshFallbackBackup(this.filePath)
    } catch {
      // 兜底备份失败不阻止解锁。
    }
  }

  private async performSave(payload: VaultPayload): Promise<{ savedAt: string; revision: number }> {
    if (
      this.status !== 'unlocked' ||
      !this.payload ||
      !this.dek ||
      !this.header ||
      !this.snapshot ||
      !this.filePath
    ) {
      throw new VaultError('E_LOCKED')
    }

    if (payload.vault.id !== this.header.vaultId) {
      throw new VaultError('E_INVALID_PAYLOAD')
    }

    if (payload.vault.revision < this.payload.vault.revision) {
      return {
        savedAt: new Date().toISOString(),
        revision: this.payload.vault.revision
      }
    }

    try {
      const previousAutoLockMinutes = this.payload.vault.settings.autoLockMinutes
      const saved = await saveVaultFile({
        path: this.filePath,
        payload,
        dek: this.dek,
        header: this.header,
        snapshot: this.snapshot
      })
      this.payload = payload
      this.vaultName = payload.vault.name
      this.header = saved.header
      this.snapshot = saved.snapshot
      const nextAutoLockMinutes = payload.vault.settings.autoLockMinutes
      if (nextAutoLockMinutes !== previousAutoLockMinutes) {
        this.autoLockMinutes = nextAutoLockMinutes
        this.startAutoLock()
      }
      return { savedAt: new Date().toISOString(), revision: payload.vault.revision }
    } catch (error) {
      const code = error instanceof VaultError ? error.code : 'E_SAVE_FAILED'
      this.events.emit(SESSION_EVENTS.saveError, { code })
      throw error
    }
  }

  private applyUnlocked(
    filePath: string,
    unlocked: {
      payload: VaultPayload
      dek: Buffer
      header: VaultHeader
      snapshot: VaultFileSnapshot
    }
  ): void {
    this.clearSensitive()
    this.cancelPasswordChangeLock()
    this.lockReason = null
    this.filePath = filePath
    this.vaultName = unlocked.payload.vault.name
    this.payload = unlocked.payload
    this.dek = unlocked.dek
    this.header = unlocked.header
    this.snapshot = unlocked.snapshot
    this.autoLockMinutes = unlocked.payload.vault.settings.autoLockMinutes
    this.status = 'unlocked'
    this.lastActivityAt = Date.now()
    this.startAutoLock()
  }

  private clearSensitive(): void {
    if (this.dek) this.dek.fill(0)
    this.dek = null
    this.payload = null
    this.stopAutoLock()
    this.clearLockWait()
  }

  private startAutoLock(): void {
    this.stopAutoLock()
    if (this.autoLockMinutes === 0) return

    this.checkTimer = setInterval(() => {
      if (
        this.status === 'unlocked' &&
        this.autoLockMinutes > 0 &&
        Date.now() - this.lastActivityAt >= this.autoLockMinutes * 60_000
      ) {
        this.beginLock()
      }
    }, this.autoLockCheckIntervalMs)
    if (typeof this.checkTimer.unref === 'function') this.checkTimer.unref()
  }

  private stopAutoLock(): void {
    if (this.checkTimer) {
      clearInterval(this.checkTimer)
      this.checkTimer = null
    }
  }

  private beginLock(): void {
    if (this.status !== 'unlocked' || this.awaitingLockAck) return
    this.awaitingLockAck = true
    const deadline = Date.now() + this.lockWaitMs
    this.events.emit(SESSION_EVENTS.lockPending, { deadline })

    this.lockWaitTimer = setTimeout(() => {
      this.lockWaitTimer = null
      this.awaitingLockAck = false
      if (this.status === 'unlocked') {
        this.performLock('idle-timeout')
        void this.releaseSessionLock()
      }
    }, this.lockWaitMs)
    if (typeof this.lockWaitTimer.unref === 'function') this.lockWaitTimer.unref()
  }

  private clearLockWait(): void {
    if (this.lockWaitTimer) {
      clearTimeout(this.lockWaitTimer)
      this.lockWaitTimer = null
    }
    this.awaitingLockAck = false
  }

  private performLock(reason: string): void {
    this.clearSensitive()
    this.cancelPasswordChangeLock()
    this.lockReason = reason
    this.autoLockMinutes = 0
    this.status = 'locked'
    this.events.emit(SESSION_EVENTS.locked, { reason })
  }

  private schedulePasswordChangeLock(): void {
    this.cancelPasswordChangeLock()
    this.passwordChangeLockTimer = setTimeout(() => {
      this.passwordChangeLockTimer = null
      if (this.status === 'unlocked') {
        this.performLock('password-changed')
        void this.releaseSessionLock()
      }
    }, this.passwordChangeLockDelayMs)
    if (typeof this.passwordChangeLockTimer.unref === 'function') {
      this.passwordChangeLockTimer.unref()
    }
  }

  private cancelPasswordChangeLock(): void {
    if (this.passwordChangeLockTimer) {
      clearTimeout(this.passwordChangeLockTimer)
      this.passwordChangeLockTimer = null
    }
  }
}
