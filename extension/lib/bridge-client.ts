/**
 * Native Messaging 客户端。
 *
 * 不直接依赖 chrome.*，端口通过 options.connectNative 注入，便于单测。
 */
import {
  BRIDGE_MANIFEST_NAME,
  BRIDGE_PROTOCOL_VERSION,
  BRIDGE_RESPONSE_TIMEOUT_MS
} from '@shared/constants'
import { ERROR_MESSAGES } from '@shared/error-codes'
import type { AppError, Result } from '@shared/types/common'
import type {
  BridgeError,
  BridgeRequest,
  BridgeRequestType,
  BridgeResponse
} from '@shared/types/bridge'

/** 宿主自身 5 秒超时，扩展侧留 3 秒余量。 */
export const EXTENSION_REQUEST_TIMEOUT_MS = BRIDGE_RESPONSE_TIMEOUT_MS + 3000

export interface BridgePortListener {
  addListener: (callback: (message: unknown) => void) => void
}

/** chrome.runtime.Port 的最小结构，避免桥接客户端依赖 chrome 类型。 */
export interface BridgePort {
  postMessage: (message: unknown) => void
  disconnect: () => void
  onMessage: BridgePortListener
  onDisconnect: BridgePortListener
}

export interface BridgeClientOptions {
  connectNative: (name: string) => BridgePort
  timeoutMs?: number
}

export interface BridgeClient {
  request: <T>(type: BridgeRequestType, payload?: unknown) => Promise<Result<T>>
  dispose: () => void
}

interface PendingRequest {
  resolve: (result: Result<unknown>) => void
  timer: ReturnType<typeof setTimeout>
}

function appNotRunning(): Result<never> {
  return {
    ok: false,
    error: { code: 'E_APP_NOT_RUNNING', message: ERROR_MESSAGES.E_APP_NOT_RUNNING }
  }
}

function isBridgeError(value: unknown): value is BridgeError {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return typeof record['code'] === 'string' && typeof record['message'] === 'string'
}

function parseResponse(message: unknown): BridgeResponse | null {
  if (typeof message !== 'object' || message === null) return null
  const record = message as Record<string, unknown>
  if (typeof record['requestId'] !== 'string') return null
  if (typeof record['protocolVersion'] !== 'number') return null
  if (typeof record['ok'] !== 'boolean') return null

  return {
    protocolVersion: record['protocolVersion'],
    requestId: record['requestId'],
    ok: record['ok'],
    data: record['data'],
    error: isBridgeError(record['error']) ? record['error'] : undefined
  }
}

function createRequestId(sequence: number): string {
  const uuid = globalThis.crypto?.randomUUID?.()
  return uuid ?? `req-${Date.now().toString(36)}-${sequence.toString(36)}`
}

export function createBridgeClient(options: BridgeClientOptions): BridgeClient {
  const timeoutMs = options.timeoutMs ?? EXTENSION_REQUEST_TIMEOUT_MS

  let port: BridgePort | null = null
  let sequence = 0
  const pending = new Map<string, PendingRequest>()

  function failAll(error: AppError): void {
    for (const [requestId, request] of pending) {
      clearTimeout(request.timer)
      request.resolve({ ok: false, error })
      pending.delete(requestId)
    }
  }

  function closePort(): void {
    const current = port
    port = null
    if (current === null) return
    try {
      current.disconnect()
    } catch {
      // 端口可能已经断开，忽略。
    }
  }

  function handleMessage(message: unknown): void {
    const response = parseResponse(message)
    if (response === null) return

    const request = pending.get(response.requestId)
    if (request === undefined) return

    clearTimeout(request.timer)
    pending.delete(response.requestId)

    if (response.protocolVersion !== BRIDGE_PROTOCOL_VERSION) {
      request.resolve({
        ok: false,
        error: { code: 'E_PROTOCOL_VERSION', message: ERROR_MESSAGES.E_PROTOCOL_VERSION }
      })
      return
    }

    if (response.ok) {
      request.resolve({ ok: true, data: response.data })
      return
    }

    request.resolve({
      ok: false,
      error: response.error ?? { code: 'E_INTERNAL', message: ERROR_MESSAGES.E_INTERNAL }
    })
  }

  function ensurePort(): BridgePort {
    if (port !== null) return port

    const created = options.connectNative(BRIDGE_MANIFEST_NAME)
    port = created

    created.onMessage.addListener(handleMessage)
    created.onDisconnect.addListener(() => {
      failAll({ code: 'E_APP_NOT_RUNNING', message: ERROR_MESSAGES.E_APP_NOT_RUNNING })
      closePort()
    })

    return created
  }

  function request<T>(type: BridgeRequestType, payload?: unknown): Promise<Result<T>> {
    let target: BridgePort
    try {
      target = ensurePort()
    } catch {
      return Promise.resolve(appNotRunning() as Result<T>)
    }

    sequence += 1
    const requestId = createRequestId(sequence)
    const message: BridgeRequest = {
      protocolVersion: BRIDGE_PROTOCOL_VERSION,
      requestId,
      type,
      ...(payload === undefined ? {} : { payload })
    }

    return new Promise<Result<T>>((resolve) => {
      const timer = setTimeout(() => {
        pending.delete(requestId)
        resolve({ ok: false, error: { code: 'E_TIMEOUT', message: ERROR_MESSAGES.E_TIMEOUT } })
      }, timeoutMs)

      pending.set(requestId, {
        resolve: (result) => {
          resolve(result as Result<T>)
        },
        timer
      })

      try {
        target.postMessage(message)
      } catch {
        clearTimeout(timer)
        pending.delete(requestId)
        closePort()
        resolve(appNotRunning() as Result<T>)
      }
    })
  }

  function dispose(): void {
    failAll({ code: 'E_INTERNAL', message: ERROR_MESSAGES.E_INTERNAL })
    closePort()
  }

  return { request, dispose }
}
