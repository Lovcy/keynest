/**
 * MV3 service worker。
 *
 * 两个职责：
 * 1. 运行时注册 content script（幂等）；
 * 2. 把 content script 的桥接请求中转到 Native Messaging host。
 *
 * content script 无法直接调用 `chrome.runtime.connectNative`，必须由这里代转。
 * 本文件不接触主密码、KEK、DEK，也不读写 `.vault`。
 */
import { ERROR_MESSAGES } from '@shared/error-codes'
import type { Result } from '@shared/types/common'
import type { BridgePort } from './lib/bridge-client'
import { handleInlineMessage, parseInlineRequest } from './lib/bridge-router'
import { createBridgeClient } from './lib/bridge-client'
import { connectBridgePort } from './lib/native-port'
import { ensureContentScriptRegistration, type ScriptingApi } from './lib/register-content-script'

function appNotRunning(): Result<never> {
  return {
    ok: false,
    error: { code: 'E_APP_NOT_RUNNING', message: ERROR_MESSAGES.E_APP_NOT_RUNNING }
  }
}

export interface BackgroundRuntime {
  onMessage: {
    addListener: (
      listener: (
        message: unknown,
        sender: unknown,
        sendResponse: (reply: unknown) => void
      ) => boolean | void
    ) => void
  }
  connectNative: (name: string) => BridgePort
  /** 读取并清除 `chrome.runtime.lastError`。 */
  readLastError: () => void
}

/**
 * 装配 background 行为。runtime 与 scripting 分开注入，便于测试。
 */
export function attachBackground(runtime: BackgroundRuntime, scripting: ScriptingApi): void {
  const client = createBridgeClient({
    connectNative: connectBridgePort(
      (name) => runtime.connectNative(name),
      () => runtime.readLastError()
    )
  })

  void ensureContentScriptRegistration(scripting).catch((error: unknown) => {
    // 注册失败不影响 popup 手动填充，静默降级；只记录错误类型，不含页面信息。
    console.warn(
      '[keynest] content script 注册失败',
      error instanceof Error ? error.message : String(error)
    )
  })

  runtime.onMessage.addListener((message, _sender, sendResponse) => {
    // 只接管内联填充消息；其他消息交由别的监听者处理。
    if (parseInlineRequest(message) === null) return undefined

    void handleInlineMessage(message, client).then((result) => {
      sendResponse(result ?? appNotRunning())
    })
    // 返回 true 表示异步响应。
    return true
  })
}

attachBackground(
  {
    onMessage: chrome.runtime.onMessage,
    connectNative: (name) => chrome.runtime.connectNative(name),
    readLastError: () => {
      // 读一次即视为已处理，Chrome 不再把它记进扩展错误页。
      void chrome.runtime.lastError
    }
  },
  chrome.scripting as unknown as ScriptingApi
)
