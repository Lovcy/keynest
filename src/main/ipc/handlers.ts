import type { z } from 'zod'
import type {
  CreateVaultResult,
  LockInput,
  OpenVaultResult,
  SaveVaultResult,
  SessionSnapshot,
  UnlockResult
} from '@shared/types/ipc'
import {
  createVaultInputSchema,
  lockInputSchema,
  openVaultInputSchema,
  saveVaultInputSchema,
  unlockInputSchema
} from '@shared/schemas/vault'
import { VaultError } from '../services/errors'
import { isVaultFilePath, isVaultPathGranted } from '../services/paths'
import type { SessionService } from '../services/session'

export function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input)
  if (!result.success) throw new VaultError('E_INVALID_INPUT')
  return result.data
}

function assertGrantedVaultPath(path: string): void {
  if (!isVaultFilePath(path) || !isVaultPathGranted(path)) {
    throw new VaultError('E_INVALID_INPUT')
  }
}

export interface VaultHandlerOptions {
  isRecentPath?: (path: string) => boolean
  recordRecentVault?: (path: string) => Promise<void> | void
  /** 保存成功后回调，用于调度自动备份。 */
  onSaved?: (vaultPath: string) => void
}

export interface VaultHandlers {
  create(input: unknown): Promise<CreateVaultResult>
  open(input: unknown): Promise<OpenVaultResult>
  unlock(input: unknown): Promise<UnlockResult>
  getSession(): SessionSnapshot
  save(input: unknown): Promise<SaveVaultResult>
  lock(input: unknown): Promise<void>
  close(): Promise<void>
  touch(): void
}

export function createVaultHandlers(
  session: SessionService,
  options: VaultHandlerOptions = {}
): VaultHandlers {
  const canOpenPath = (path: string): boolean =>
    isVaultFilePath(path) && (isVaultPathGranted(path) || options.isRecentPath?.(path) === true)

  const recordRecent = async (path: string): Promise<void> => {
    try {
      await options.recordRecentVault?.(path)
    } catch {
      // 最近密码库写入失败不影响已成功的创建或打开。
    }
  }

  return {
    async create(input) {
      const parsed = parseInput(createVaultInputSchema, input)
      assertGrantedVaultPath(parsed.path)
      const created = await session.create(parsed)
      await recordRecent(parsed.path)
      return created
    },

    async open(input) {
      const parsed = parseInput(openVaultInputSchema, input)
      if (!canOpenPath(parsed.path)) throw new VaultError('E_INVALID_INPUT')
      const opened = await session.open(parsed.path)
      await recordRecent(parsed.path)
      return opened
    },

    async unlock(input) {
      const parsed = parseInput(unlockInputSchema, input)
      return session.unlock(parsed.password)
    },

    getSession() {
      return session.getSession()
    },

    async save(input) {
      const parsed = parseInput(saveVaultInputSchema, input)
      const result = await session.save(parsed.payload)
      const filePath = session.getSession().filePath
      if (filePath) options.onSaved?.(filePath)
      return result
    },

    async lock(input) {
      const parsed = parseInput(lockInputSchema, input ?? {}) as LockInput
      if (session.getSession().status !== 'unlocked') {
        throw new VaultError('E_LOCKED')
      }
      await session.lock(parsed.reason ?? 'manual')
    },

    async close() {
      await session.close()
    },

    touch() {
      session.touch()
    }
  }
}
