import { resolve } from 'node:path'
import { countImportStats } from '@shared/merge'
import type { DecryptImportResult, ExportVaultResult } from '@shared/types/ipc'
import type { VaultPayload } from '@shared/types/vault'
import { createVaultContainer } from './crypto'
import { VaultError } from './errors'
import { isVaultFilePath, isVaultPathGranted, normalizeVaultPath } from './paths'
import { assertPayloadIntegrity } from './payload-integrity'
import type { SessionService } from './session'
import { unlockVaultFile, writeFileAtomic } from './vault-file'

export interface ExportVaultOptions {
  session: SessionService
  payload: VaultPayload
  targetPath: string
  exportPassword: string
  passwordMode: 'master' | 'custom'
  appVersion: string
}

function pathKey(path: string): string {
  const normalized = resolve(normalizeVaultPath(path))
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized
}

function assertUnlocked(session: SessionService): void {
  if (session.getSession().status !== 'unlocked') throw new VaultError('E_LOCKED')
}

function assertGrantedVaultPath(path: string): void {
  if (!isVaultFilePath(path) || !isVaultPathGranted(path)) {
    throw new VaultError('E_INVALID_INPUT')
  }
}

export async function exportVaultFile(options: ExportVaultOptions): Promise<ExportVaultResult> {
  assertUnlocked(options.session)
  const currentPath = options.session.getSession().filePath
  if (!currentPath) throw new VaultError('E_LOCKED')

  assertGrantedVaultPath(options.targetPath)
  if (pathKey(currentPath) === pathKey(options.targetPath)) {
    throw new VaultError('E_INVALID_INPUT')
  }
  if (options.payload.vault.id !== options.session.getVaultId()) {
    throw new VaultError('E_INVALID_PAYLOAD')
  }
  if (options.passwordMode === 'custom' && options.exportPassword.length < 8) {
    throw new VaultError('E_INVALID_INPUT')
  }

  if (options.passwordMode === 'master') {
    const verified = await unlockVaultFile(currentPath, options.exportPassword, undefined, {
      migrate: false
    })
    try {
      if (
        verified.header.vaultId !== options.session.getVaultId() ||
        !options.session.matchesDek(verified.dek)
      ) {
        throw new VaultError('E_BAD_PASSWORD_OR_CORRUPT')
      }
    } finally {
      verified.dek.fill(0)
    }
  }

  assertPayloadIntegrity(options.payload)

  // 回收站不随导出扩散：导出文件只含有效凭据。
  const exportPayload: VaultPayload = { ...options.payload, trash: [] }

  let created: Awaited<ReturnType<typeof createVaultContainer>>
  try {
    created = await createVaultContainer({
      payload: exportPayload,
      password: options.exportPassword,
      vaultId: exportPayload.vault.id,
      appVersion: options.appVersion
    })
  } catch {
    throw new VaultError('E_EXPORT_FAILED')
  }

  try {
    await writeFileAtomic(options.targetPath, created.bytes)
  } catch {
    throw new VaultError('E_EXPORT_FAILED')
  } finally {
    created.dek.fill(0)
  }

  return { exportedAt: new Date().toISOString() }
}

export async function decryptImportFile(options: {
  session: SessionService
  path: string
  password: string
}): Promise<DecryptImportResult> {
  assertUnlocked(options.session)
  assertGrantedVaultPath(options.path)

  const unlocked = await unlockVaultFile(options.path, options.password, undefined, {
    migrate: false
  })
  try {
    assertPayloadIntegrity(unlocked.payload)
    // 回收站不随导入进入当前密码库。
    const payload: VaultPayload = { ...unlocked.payload, trash: [] }
    return {
      payload,
      stats: countImportStats(payload)
    }
  } finally {
    unlocked.dek.fill(0)
  }
}
