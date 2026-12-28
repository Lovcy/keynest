/**
 * 扩展内部消息路由：把 content script 的请求转成桥接请求。
 *
 * 不依赖 chrome.*，端口通过参数注入，便于单测。
 * 页面脚本无法伪造这些消息——`chrome.runtime` 通道不接受网页的 postMessage。
 */
import type { Result } from '@shared/types/common'
import type { FillDataResult, MatchesResult } from '@shared/types/bridge'
import { ERROR_MESSAGES } from '@shared/error-codes'
import type { BridgeClient } from './bridge-client'

export const INLINE_MATCHES_MESSAGE = 'KEYNEST_INLINE_MATCHES'
export const INLINE_FILL_MESSAGE = 'KEYNEST_INLINE_FILL'

export interface InlineMatchesRequest {
  type: typeof INLINE_MATCHES_MESSAGE
  origin: string
}

export interface InlineFillRequest {
  type: typeof INLINE_FILL_MESSAGE
  origin: string
  credentialId: string
  itemId?: string
}

export type InlineRequest = InlineMatchesRequest | InlineFillRequest

function fail(code: keyof typeof ERROR_MESSAGES): Result<never> {
  return { ok: false, error: { code, message: ERROR_MESSAGES[code] } }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 2048
}

/** 只接受两种已知消息；字段类型不符一律视为非法。 */
export function parseInlineRequest(message: unknown): InlineRequest | null {
  if (!isRecord(message)) return null
  const origin = message['origin']
  if (!isNonEmptyString(origin)) return null

  if (message['type'] === INLINE_MATCHES_MESSAGE) {
    return { type: INLINE_MATCHES_MESSAGE, origin }
  }

  if (message['type'] === INLINE_FILL_MESSAGE) {
    const credentialId = message['credentialId']
    if (typeof credentialId !== 'string' || credentialId.length === 0) return null
    const itemId = message['itemId']
    if (itemId !== undefined && (typeof itemId !== 'string' || itemId.length === 0)) return null
    return {
      type: INLINE_FILL_MESSAGE,
      origin,
      credentialId,
      ...(itemId === undefined ? {} : { itemId })
    }
  }

  return null
}

/**
 * 处理一条 content script 消息。
 * 返回 `null` 表示不是本模块负责的消息，调用方可继续交给其他监听者。
 */
export async function handleInlineMessage(
  message: unknown,
  client: BridgeClient
): Promise<Result<MatchesResult> | Result<FillDataResult> | null> {
  const request = parseInlineRequest(message)
  if (request === null) return null

  if (request.type === INLINE_MATCHES_MESSAGE) {
    return client.request<MatchesResult>('GET_MATCHES', { origin: request.origin })
  }

  const payload =
    request.itemId === undefined
      ? { origin: request.origin, credentialId: request.credentialId }
      : { origin: request.origin, credentialId: request.credentialId, itemId: request.itemId }
  return client.request<FillDataResult>('GET_FILL_DATA', payload)
}

export { fail as inlineFail }
