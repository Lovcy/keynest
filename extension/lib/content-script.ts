/**
 * content script 的消息处理。
 *
 * 不直接引用 chrome.*，作用域通过参数注入，便于单测。
 */
import { applyFill } from './fill-fields'
import type { FillValues } from './fill-fields'

export const FILL_MESSAGE_TYPE = 'KEYNEST_FILL'
export const CONTENT_SCRIPT_LOADED_FLAG = 'keynestContentScriptLoaded'

export type FillFailureReason = 'NO_PASSWORD_FIELD' | 'FILL_FAILED'

export interface FillReply {
  ok: boolean
  reason?: FillFailureReason
}

export type ContentMessageListener = (
  message: unknown,
  sender: unknown,
  sendResponse: (reply: FillReply) => void
) => void

export interface ContentScriptScope {
  chrome: {
    runtime: {
      onMessage: { addListener: (listener: ContentMessageListener) => void }
    }
  }
  [key: string]: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function isFillMessage(message: unknown): boolean {
  return isRecord(message) && message['type'] === FILL_MESSAGE_TYPE
}

export function handleFillMessage(message: unknown): FillReply {
  if (!isRecord(message) || message['type'] !== FILL_MESSAGE_TYPE) {
    return { ok: false, reason: 'FILL_FAILED' }
  }

  const password = message['password']
  if (typeof password !== 'string') return { ok: false, reason: 'FILL_FAILED' }

  const username = message['username']
  const values: FillValues = typeof username === 'string' ? { username, password } : { password }

  return applyFill(document, values) ? { ok: true } : { ok: false, reason: 'NO_PASSWORD_FIELD' }
}

/**
 * 注册填充消息监听。重复注入时直接返回，避免重复注册。
 */
export function registerContentScript(scope?: ContentScriptScope): ContentScriptScope {
  const target: ContentScriptScope = scope ?? (globalThis as unknown as ContentScriptScope)

  if (target[CONTENT_SCRIPT_LOADED_FLAG] === true) return target
  target[CONTENT_SCRIPT_LOADED_FLAG] = true

  target.chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!isFillMessage(message)) return
    sendResponse(handleFillMessage(message))
  })

  return target
}
