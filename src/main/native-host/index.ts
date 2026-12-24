import { app } from 'electron'
import { promises as fs } from 'node:fs'
import { createConnection, type Socket } from 'node:net'
import { join } from 'node:path'
import {
  BRIDGE_INFO_FILE_NAME,
  BRIDGE_PROTOCOL_VERSION,
  BRIDGE_RESPONSE_TIMEOUT_MS
} from '@shared/constants'
import { ERROR_MESSAGES } from '@shared/error-codes'
import type { ErrorCode } from '@shared/error-codes'
import { BridgeFrameDecoder, encodeBridgeFrame } from '@shared/bridge-protocol'
import type { BridgeInfo, BridgeResponse } from '@shared/types/bridge'

function errorResponse(requestId: string, code: ErrorCode): BridgeResponse {
  return {
    protocolVersion: BRIDGE_PROTOCOL_VERSION,
    requestId,
    ok: false,
    error: { code, message: ERROR_MESSAGES[code] }
  }
}

function connect(pipeName: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(pipeName, () => resolve(socket))
    socket.once('error', reject)
  })
}

async function readBridgeInfo(infoPath: string): Promise<BridgeInfo | null> {
  try {
    const raw = await fs.readFile(infoPath, 'utf8')
    const parsed = JSON.parse(raw) as Partial<BridgeInfo>
    if (typeof parsed.pipeName !== 'string' || parsed.pipeName === '') return null
    return { pipeName: parsed.pipeName, protocolVersion: 1, pid: 0 }
  } catch {
    return null
  }
}

export interface NativeHostOptions {
  /** 测试注入；默认使用 process.stdin/stdout。 */
  stdin?: NodeJS.ReadableStream
  stdout?: NodeJS.WritableStream
  /** 测试注入；默认 `<userData>/bridge.json`。 */
  infoPath?: string
  /** 测试注入；默认 `process.exit`。 */
  exit?: (code: number) => void
  responseTimeoutMs?: number
}

/**
 * Native Messaging host 主循环：stdin/stdout 与主实例的命名管道之间转发桥接帧。
 * host 不持有 payload，也不缓存任何响应明文。
 */
export async function runNativeHost(options: NativeHostOptions = {}): Promise<void> {
  const stdin = options.stdin ?? process.stdin
  const stdout = options.stdout ?? process.stdout
  const exit = options.exit ?? ((code: number) => process.exit(code))
  const timeoutMs = options.responseTimeoutMs ?? BRIDGE_RESPONSE_TIMEOUT_MS

  app.disableHardwareAcceleration()
  await app.whenReady()

  const infoPath = options.infoPath ?? join(app.getPath('userData'), BRIDGE_INFO_FILE_NAME)
  const info = await readBridgeInfo(infoPath)

  let socket: Socket | null = null
  let pending: { resolve: (response: BridgeResponse) => void; timer: NodeJS.Timeout } | null = null

  if (info) {
    socket = await connect(info.pipeName).catch(() => null)
    if (socket) {
      const pipeDecoder = new BridgeFrameDecoder()
      socket.on('data', (chunk: Buffer) => {
        for (const result of pipeDecoder.push(chunk)) {
          if (!pending) continue
          clearTimeout(pending.timer)
          const resolve = pending.resolve
          pending = null
          resolve(
            result.status === 'message'
              ? (result.message as BridgeResponse)
              : errorResponse('', result.code)
          )
        }
      })
      socket.on('error', () => {
        socket = null
      })
      socket.on('close', () => {
        socket = null
      })
    }
  }

  const respond = (response: BridgeResponse): void => {
    try {
      stdout.write(Buffer.from(encodeBridgeFrame(response)))
    } catch {
      // stdout 已关闭或响应超出单帧上限时不再写入；host 会在 stdin 结束时退出。
    }
  }

  const roundTrip = (frame: Uint8Array, requestId: string): Promise<BridgeResponse> => {
    if (!socket) return Promise.resolve(errorResponse(requestId, 'E_APP_NOT_RUNNING'))
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pending = null
        resolve(errorResponse(requestId, 'E_TIMEOUT'))
      }, timeoutMs)
      pending = { resolve, timer }
      socket?.write(Buffer.from(frame))
    })
  }

  const decoder = new BridgeFrameDecoder()
  let chain: Promise<void> = Promise.resolve()

  stdin.on('data', (chunk: Buffer) => {
    for (const result of decoder.push(chunk)) {
      if (result.status === 'error') {
        respond(errorResponse('', result.code))
        continue
      }
      const requestId =
        typeof (result.message as { requestId?: unknown }).requestId === 'string'
          ? (result.message as { requestId: string }).requestId
          : ''
      chain = chain.then(async () => {
        respond(await roundTrip(encodeBridgeFrame(result.message), requestId))
      })
    }
  })

  stdin.on('end', () => {
    socket?.destroy()
    exit(0)
  })
}
