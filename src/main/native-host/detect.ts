import { fstatSync } from 'node:fs'

/**
 * Chrome/Edge 以管道 stdin/stdout 启动 Native Messaging host；
 * 用户双击启动时 stdin/stdout 是 NULL 或控制台，不是管道。
 */
export function isNativeHostMode(): boolean {
  try {
    return fstatSync(0).isFIFO() && fstatSync(1).isFIFO()
  } catch {
    return false
  }
}
