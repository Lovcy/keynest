import { BACKUP_REMINDER_INTERVAL_MS } from './constants'
import type { VaultPayload } from './types/vault'

export interface BackupStatus {
  lastExportedAt: string | null
  updatedAt: string
  hasUnbackedChanges: boolean
}

function hasUnbackedChanges(updatedAt: string, lastExportedAt: string | null): boolean {
  if (lastExportedAt === null) return true

  const updatedTime = Date.parse(updatedAt)
  const exportedTime = Date.parse(lastExportedAt)
  if (Number.isNaN(exportedTime) || Number.isNaN(updatedTime)) {
    return updatedAt !== lastExportedAt
  }
  return updatedTime > exportedTime
}

export function getBackupStatus(payload: VaultPayload): BackupStatus {
  const { lastExportedAt, updatedAt } = payload.vault
  return {
    lastExportedAt,
    updatedAt,
    hasUnbackedChanges: hasUnbackedChanges(updatedAt, lastExportedAt)
  }
}

export interface BackupReminderInput {
  payload: VaultPayload
  enabled: boolean
  now: number
  dismissed: boolean
}

export function shouldShowBackupReminder({
  payload,
  enabled,
  now,
  dismissed
}: BackupReminderInput): boolean {
  if (!enabled || dismissed) return false

  const status = getBackupStatus(payload)
  if (!status.hasUnbackedChanges) return false
  if (status.lastExportedAt === null) return true

  const exportedAt = Date.parse(status.lastExportedAt)
  if (Number.isNaN(exportedAt)) return true
  return now - exportedAt > BACKUP_REMINDER_INTERVAL_MS
}
