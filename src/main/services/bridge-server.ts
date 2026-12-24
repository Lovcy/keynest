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
import type { BridgeInfo, BridgeResponse } from '@shared/types/bridge'

export interface BridgeServerOptions {
  /** `<userData>/bridge.json` 的完整路径。 */
  infoPath: string
  /** 可注入管道名，便于测试；默认 `\\.\pipe\keynest-<uuid>`。 */
  pipeName?: string
  handle: (message: unknown) => BridgeResponse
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

  async start(): Promise<void> {
    const server = createServer((socket) => {
      this.sockets.add(socket)
      const decoder = new BridgeFrameDecoder()

      socket.on('data', (chunk: Buffer) => {
        for (const result of decoder.push(chunk)) {
          if (!socket.writable) return
          if (result.status === 'error') {
            socket.write(Buffer.from(encodeBridgeFrame(errorResponse(result.code))))
            continue
          }
          try {
            socket.write(Buffer.from(encodeBridgeFrame(this.options.handle(result.message))))
          } catch {
            socket.write(Buffer.from(encodeBridgeFrame(errorResponse('E_INTERNAL'))))
          }
        }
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
