import { app } from 'electron'
import { createReadStream, writeSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import { createConnection, type Socket } from 'node:net'
import { BRIDGE_PROTOCOL_VERSION, BRIDGE_RESPONSE_TIMEOUT_MS } from '@shared/constants'
import { ERROR_MESSAGES } from '@shared/error-codes'
import type { ErrorCode } from '@shared/error-codes'
import { BridgeFrameDecoder, encodeBridgeFrame } from '@shared/bridge-protocol'
import type { BridgeInfo, BridgeResponse } from '@shared/types/bridge'
import { resolveBridgeInfoPath } from '../services/bridge-server'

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

/** host 的输出端；测试可注入。 */
export interface HostWriter {
  write: (frame: Uint8Array) => void
}

/**
 * Electron 在 Windows 上启动时会先向 stdout 写 2 字节的 `\r\n`（早于任何应用代码执行），
 * 而 Chrome 把 host stdout 的前 4 字节当作消息长度，这 2 字节会让整个通道失步。
 *
 * 补偿办法：host 启动后先写一条 2573 字节的合法空消息。Chrome 读到的长度是
 * `0x0a0d`（`\r\n` 的数值），正好等于这条消息的长度，于是它把 `\r\n` 连同本帧一起消费掉，
 * 之后的帧恢复对齐。空消息的 `requestId` 为空串，扩展侧按未知请求直接丢弃。
 *
 * 该偏移由 Electron 的启动行为决定，`src/test/e2e-extension` 的端到端用例会在真实
 * Chrome 下验证；Electron 升级后若行为变化，用例会失败。
 */
export const STDOUT_ALIGNMENT_PRIMER_BYTES = 2573

export function encodeStdoutAlignmentPrimer(): Uint8Array {
  const base = JSON.stringify({
    protocolVersion: BRIDGE_PROTOCOL_VERSION,
    requestId: '',
    ok: true,
    data: null
  })
  const padded = base.padEnd(STDOUT_ALIGNMENT_PRIMER_BYTES, ' ')
  // 前两字节补上 Chrome 已经读走的 `\r\n`，使长度字段落在正确位置。
  return Buffer.concat([Buffer.from([0, 0]), Buffer.from(padded, 'utf8')])
}

export interface NativeHostOptions {
  /** 测试注入；默认读 fd 0。 */
  stdin?: NodeJS.ReadableStream
  /** 测试注入；默认写 fd 1。 */
  stdout?: HostWriter
  /** 测试注入；默认由 `resolveBridgeInfoPath` 推导。 */
  infoPath?: string
  /** 测试注入；默认 `process.exit`。 */
  exit?: (code: number) => void
  /** 是否补发 stdout 对齐帧；真实 host 进程需要，单元测试注入 stdout 时不需要。 */
  primeStdout?: boolean
  responseTimeoutMs?: number
}

/**
 * Native Messaging host 主循环：stdin/stdout 与主实例的命名管道之间转发桥接帧。
 * host 不持有 payload，也不缓存任何响应明文。
 *
 * stdio 直接读写 fd 0/1：Electron 的 GUI 进程里 `process.stdin`/`process.stdout`
 * 不可靠（stdout 写入会被静默丢弃），而 Chrome 给的管道就在 fd 0/1 上。
 */
export async function runNativeHost(options: NativeHostOptions = {}): Promise<void> {
  const stdin: NodeJS.ReadableStream =
    options.stdin ?? createReadStream('', { fd: 0, autoClose: false })
  const stdout: HostWriter = options.stdout ?? {
    write: (frame) => {
      try {
        writeSync(1, frame)
      } catch {
        // stdout 已关闭时不再写入；host 会在 stdin 结束时退出。
      }
    }
  }
  const exit = options.exit ?? ((code: number) => process.exit(code))
  const timeoutMs = options.responseTimeoutMs ?? BRIDGE_RESPONSE_TIMEOUT_MS

  app.disableHardwareAcceleration()
  await app.whenReady()

  const infoPath = options.infoPath ?? resolveBridgeInfoPath(app.getPath('userData'))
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
    stdout.write(Buffer.from(encodeBridgeFrame(response)))
  }

  if (options.primeStdout === true) {
    stdout.write(encodeStdoutAlignmentPrimer())
  }

  const roundTrip = (frame: Uint8Array, requestId: string): Promise<BridgeResponse> => {
    if (socket === null) return Promise.resolve(errorResponse(requestId, 'E_APP_NOT_RUNNING'))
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
