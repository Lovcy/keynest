/**
 * 密码历史的纯函数规则。
 *
 * 约束（见 openspec/changes/keynest-2-password-history/design.md D4）：
 * - 不依赖 Node/Electron，随机 id 由调用方注入。
 * - 历史按时间倒序，`[0]` 是最新一条。
 * - 空旧值不产生历史条目。
 * - 最多保留 `PASSWORD_HISTORY_LIMIT` 条。
 */

import type { PasswordHistoryEntry } from './types/vault'

/** 每个账号项最多保留的历史条数。 */
export const PASSWORD_HISTORY_LIMIT = 10

export interface RestoredPassword {
  currentPassword: string
  entries: PasswordHistoryEntry[]
}

/**
 * 是否需要记录历史：银行卡 PIN 不记、空旧值不记、新旧相同不记。
 *
 * 三条记录路径共用此判定，避免「表单记了、导入没记」的分叉。
 */
export function shouldRecordPasswordHistory(
  previousPassword: string,
  nextPassword: string,
  isBankCard: boolean
): boolean {
  return !isBankCard && previousPassword !== '' && previousPassword !== nextPassword
}

/**
 * 把被替换掉的旧密码追加到历史头部。
 *
 * - `previousPassword === ''` 时原样返回（空值不是有效历史）。
 * - 超过上限时裁掉最旧的一条。
 */
export function appendPasswordHistory(
  entries: readonly PasswordHistoryEntry[],
  previousPassword: string,
  changedAt: string,
  createId: () => string
): PasswordHistoryEntry[] {
  if (previousPassword === '') return [...entries]
  const next: PasswordHistoryEntry = { id: createId(), value: previousPassword, changedAt }
  return [next, ...entries].slice(0, PASSWORD_HISTORY_LIMIT)
}

/**
 * 用某条历史替换当前密码。
 *
 * - 找不到 `entryId` 返回 `null`，不改动任何数据。
 * - 恢复后该条从历史中移除，原当前密码（非空时）作为最新一条进入历史。
 */
export function restorePasswordHistory(
  entries: readonly PasswordHistoryEntry[],
  entryId: string,
  currentPassword: string,
  changedAt: string,
  createId: () => string
): RestoredPassword | null {
  const target = entries.find((entry) => entry.id === entryId)
  if (!target) return null
  const remaining = entries.filter((entry) => entry.id !== entryId)
  return {
    currentPassword: target.value,
    entries: appendPasswordHistory(remaining, currentPassword, changedAt, createId)
  }
}
