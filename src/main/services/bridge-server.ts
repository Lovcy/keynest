import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { createServer, type Server, type Socket } from 'node:net'
import { join } from 'node:path'
import {
  BRIDGE_INFO_FILE_NAME,
  BRIDGE_INFO_PATH_ENV,
  BRIDGE_PROTOCOL_VERSION
} from '@shared/constants'
import { ERROR_MESSAGES } from '@shared/error-codes'
import type { ErrorCode } from '@shared/error-codes'
import { BridgeFrameDecoder, encodeBridgeFrame } from '@shared/bridge-protocol'
import type { BridgeFrameResult } from '@shared/bridge-protocol'
import type { BridgeInfo, BridgeResponse } from '@shared/types/bridge'

export interface BridgeServerOptions {
  /** `<userData>/bridge.json` 的完整路径。 */
  infoPath: string
  /** 可注入管道名，便于测试；默认 `\\.\pipe\keynest-<uuid>`。 */
  pipeName?: string
  /**
   * 处理一条消息。写消息需要等待「主进程 → 界面 → 落盘 → 回执」的往返，
   * 因此允许返回 Promise；同一连接上的帧按到达顺序串行处理。
   */
  handle: (message: unknown) => BridgeResponse | Promise<BridgeResponse>
}

function errorResponse(code: ErrorCode): BridgeResponse {
  return {
    protocolVersion: BRIDGE_PROTOCOL_VERSION,
    requestId: '',
    ok: false,
    error: { code, message: ERROR_MESSAGES[code] }
  }
}

/**
 * 主实例侧的桥接服务端：在 Windows 命名管道上收发桥接帧，
 * 并把连接信息写入 `<userData>/bridge.json` 供 host 读取。
 */
export class BridgeServer {
  private server: Server | null = null
  private readonly pipeName: string
  private readonly sockets = new Set<Socket>()

  constructor(private readonly options: BridgeServerOptions) {
    this.pipeName = options.pipeName ?? `\\\\.\\pipe\\keynest-${randomUUID()}`
  }

  getPipeName(): string {
    return this.pipeName
  }

  /** 按顺序处理一批帧；单帧处理失败不影响后续帧。 */
  private async writeResults(socket: Socket, results: BridgeFrameResult[]): Promise<void> {
    for (const result of results) {
      if (!socket.writable) return

      if (result.status === 'error') {
        this.write(socket, errorResponse(result.code))
        continue
      }

      let response: BridgeResponse
      try {
        response = await this.options.handle(result.message)
      } catch {
        response = errorResponse('E_INTERNAL')
      }
      if (!socket.writable) return
      this.write(socket, response)
    }
  }

  private write(socket: Socket, response: BridgeResponse): void {
    try {
      socket.write(Buffer.from(encodeBridgeFrame(response)))
    } catch {
      // 连接已不可写时忽略；错误由 close/error 事件处理。
    }
  }

  async start(): Promise<void> {
    const server = createServer((socket) => {
      this.sockets.add(socket)
      const decoder = new BridgeFrameDecoder()
      // 同一连接上的帧串行处理：解码同步进行，写入按到达顺序排队，
      // 避免异步响应（写消息）导致响应乱序。
      let queue: Promise<void> = Promise.resolve()

      socket.on('data', (chunk: Buffer) => {
        const results = decoder.push(chunk)
        queue = queue.then(() => this.writeResults(socket, results)).catch(() => undefined)
      })

      socket.on('error', () => {
        this.sockets.delete(socket)
      })
      socket.on('close', () => {
        this.sockets.delete(socket)
      })
    })

    this.server = server
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(this.pipeName, () => {
        server.removeListener('error', reject)
        resolve()
      })
    })

    const info: BridgeInfo = {
      pipeName: this.pipeName,
      protocolVersion: BRIDGE_PROTOCOL_VERSION,
      pid: process.pid
    }
    await fs.writeFile(this.options.infoPath, JSON.stringify(info), { mode: 0o600 })
  }

  async stop(): Promise<void> {
    for (const socket of this.sockets) socket.destroy()
    this.sockets.clear()

    const server = this.server
    this.server = null
    if (server) {
      await new Promise<void>((resolve) => {
        server.close(() => resolve())
      })
    }

    await fs.unlink(this.options.infoPath).catch(() => undefined)
  }
}

export function bridgeInfoPath(userDataDir: string): string {
  return join(userDataDir, BRIDGE_INFO_FILE_NAME)
}

/**
 * bridge.json 的路径。默认 `<userData>/bridge.json`；
 * 设置 `KEYNEST_BRIDGE_INFO_PATH` 可覆盖，供 E2E 与便携场景使用。
 */
export function resolveBridgeInfoPath(
  userDataDir: string,
  env: NodeJS.ProcessEnv = process.env
): string {
  const override = env[BRIDGE_INFO_PATH_ENV]
  return typeof override === 'string' && override !== '' ? override : bridgeInfoPath(userDataDir)
}
