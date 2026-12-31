import type { BridgePort } from './bridge-client'

/** 读取并清除 `chrome.runtime.lastError`；由调用方注入，便于单测。 */
export type ReadLastError = () => void

/**
 * 给 Native Messaging 端口补上「读掉 lastError」的处理。
 *
 * `chrome.runtime.connectNative` 失败时（host 未注册、manifest 缺失、exe 路径失效）
 * 不会抛异常，而是返回一个立即断开的端口，并把原因写进 `chrome.runtime.lastError`。
 * 该字段只要没被读取，Chrome 就视为未处理错误，记进扩展错误页：
 * `Unchecked runtime.lastError: Specified native messaging host not found`。
 *
 * 端口之后异常断开（host 崩溃、被结束）时 Chrome 也会写 lastError，
 * 所以断开监听里再读一次。上层对这些情况统一降级为 `E_APP_NOT_RUNNING`，
 * 因此这里只负责「认领」错误，不改变行为。
 *
 * 包装器放在注入侧而不是 `bridge-client`：后者不依赖 `chrome.*`，端口由
 * `options.connectNative` 注入，便于单测。
 */
export function connectBridgePort(
  connect: (name: string) => BridgePort,
  readLastError: ReadLastError
): (name: string) => BridgePort {
  return (name) => {
    const port = connect(name)
    readLastError()
    port.onDisconnect.addListener(() => {
      readLastError()
    })
    return port
  }
}
