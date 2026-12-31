/**
 * 备份中心的 IPC 数据类型。
 * 只描述备份文件的位置、时间、大小与内容统计，不包含任何凭据内容或密钥。
 */

import type { VaultPayload } from './vault'

/**
 * 备份与当前密码库的关系，由主进程免密判定（只读文件字节与容器头部，不解密）。
 * - `identical`：与当前密码库文件逐字节一致，备份之后没有保存过。
 * - `changed`：属于当前密码库，但文件内容已不同，备份之后保存过。
 * - `foreign`：不属于当前密码库。
 * - `unknown`：文件不可读或备份头部无法解析，无法比较。
 */
export type BackupVaultRelation = 'identical' | 'changed' | 'foreign' | 'unknown'

/** 备份条目：路径、创建时间（ISO）、字节大小与免密判定的关系。 */
export interface BackupInfo {
  path: string
  createdAt: string
  size: number
  relation: BackupVaultRelation
}

/** 自动备份状态：触发延迟与已排队备份的预计生成时间。 */
export interface AutoBackupStatus {
  /** 保存后延迟多久生成备份（毫秒）。 */
  delayMs: number
  /** 已排队备份的预计生成时间（ISO）；没有排队中的备份、开关关闭或会话已变更时为 `null`。 */
  nextRunAt: string | null
}

/** 备份中心列表结果：当前密码库的备份与自动备份状态。 */
export interface BackupListResult {
  backups: BackupInfo[]
  autoBackup: AutoBackupStatus
}

/** 备份内容统计，用于向用户展示备份规模。 */
export interface BackupStats {
  credentials: number
  items: number
  images: number
}

/** 验证结果：备份创建时间与内容统计。 */
export interface BackupVerifyResult {
  createdAt: string
  stats: BackupStats
}

/**
 * 恢复结果与验证结果同构，并带上恢复后的 payload，
 * 让渲染进程立即用备份内容刷新界面，避免用旧数据覆盖已恢复的文件。
 */
export interface BackupRestoreResult extends BackupVerifyResult {
  payload: VaultPayload
}

/** 备份验证/恢复入参：备份路径与当前主密码。 */
export interface BackupPathInput {
  path: string
  password: string
}
