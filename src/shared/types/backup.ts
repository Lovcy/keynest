/**
 * 备份中心的 IPC 数据类型。
 * 只描述备份文件的位置、时间、大小与内容统计，不包含任何凭据内容或密钥。
 */

import type { VaultPayload } from './vault'

/** 备份条目：路径、创建时间（ISO）与字节大小。 */
export interface BackupInfo {
  path: string
  createdAt: string
  size: number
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
