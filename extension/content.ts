import { ERROR_MESSAGES } from '@shared/error-codes'
import type { Result } from '@shared/types/common'
import { attachInlineFillTrigger, registerContentScript } from './lib/content-script'
import type { InlineRequest } from './lib/bridge-router'

registerContentScript()

function appNotRunning(): Result<never> {
  return {
    ok: false,
    error: { code: 'E_APP_NOT_RUNNING', message: ERROR_MESSAGES.E_APP_NOT_RUNNING }
  }
}

/**
 * 把消息交给 background service worker。
 * content script 无法直接 connectNative，必须经 worker 中转。
 */
function sendMessage(message: InlineRequest): Promise<Result<unknown>> {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (reply: unknown) => {
        if (chrome.runtime.lastError) {
          resolve(appNotRunning())
          return
        }
        resolve((reply ?? appNotRunning()) as Result<unknown>)
      })
    } catch {
      resolve(appNotRunning())
    }
  })
}

// 聚焦密码框时才查询；不自动填充、不提交表单。
attachInlineFillTrigger({ doc: document, sendMessage })
