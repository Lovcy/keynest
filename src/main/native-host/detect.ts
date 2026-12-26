import { fstatSync } from 'node:fs'

/** POSIX 文件类型掩码与 FIFO 类型位。 */
const S_IFMT = 0o170000
const S_IFIFO = 0o010000

/**
 * 判断 fstat 的 mode 是否表示管道。
 *
 * Windows 上 `Stats.isFIFO()` 对管道返回 false（mode 实际是 S_IFIFO），
 * 因此这里直接按位判断，避免 host 模式判定失效。
 */
export function isPipeMode(mode: number): boolean {
  return (mode & S_IFMT) === S_IFIFO
}

export interface FileStatLike {
  mode: number
}

/**
 * Chrome/Edge 以管道 stdin/stdout 启动 Native Messaging host；
 * 用户双击启动时 stdin/stdout 是 NULL 或控制台，不是管道。
 */
export function isNativeHostMode(fstat: (fd: number) => FileStatLike = fstatSync): boolean {
  try {
    return isPipeMode(fstat(0).mode) && isPipeMode(fstat(1).mode)
  } catch {
    return false
  }
}
