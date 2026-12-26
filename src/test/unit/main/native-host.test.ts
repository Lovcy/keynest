import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { createServer, type Socket } from 'node:net'
import { PassThrough } from 'node:stream'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BRIDGE_PROTOCOL_VERSION } from '@shared/constants'
import { BridgeFrameDecoder, encodeBridgeFrame } from '@shared/bridge-protocol'
import type { BridgeResponse } from '@shared/types/bridge'

const mocks = vi.hoisted(() => ({
  disableHardwareAcceleration: vi.fn(),
  whenReady: vi.fn(async () => undefined),
  getPath: vi.fn(() => '')
}))

vi.mock('electron', () => ({
  app: {
    disableHardwareAcceleration: mocks.disableHardwareAcceleration,
    whenReady: mocks.whenReady,
    getPath: mocks.getPath
  }
}))

import { runNativeHost, encodeStdoutAlignmentPrimer } from '../../../main/native-host'
import { BridgeServer, bridgeInfoPath } from '../../../main/services/bridge-server'

let directory: string
let infoPath: string
let pipeName: string
let server: BridgeServer | null = null

function createIo() {
  const stdin = new PassThrough()
  const stdout = new PassThrough()
  const frames: unknown[] = []
  const decoder = new BridgeFrameDecoder()

  stdout.on('data', (chunk: Buffer) => {
    for (const result of decoder.push(chunk)) {
      if (result.status === 'message') frames.push(result.message)
    }
  })

  return { stdin, stdout, frames }
}

async function waitForFrame(frames: unknown[], count = 1): Promise<unknown> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (frames.length >= count) return frames[count - 1]
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error('timed out waiting for host frame')
}

function send(stdin: PassThrough, message: unknown): void {
  stdin.write(Buffer.from(encodeBridgeFrame(message)))
}

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'keynest-host-'))
  infoPath = bridgeInfoPath(directory)
  mocks.getPath.mockReturnValue(directory)
  pipeName =
    process.platform === 'win32'
      ? `\\\\.\\pipe\\keynest-host-${randomUUID()}`
      : join(directory, `host-${randomUUID()}.sock`)
})

afterEach(async () => {
  await server?.stop()
  server = null
  await fs.rm(directory, { recursive: true, force: true })
})

describe('Native Messaging host', () => {
  it('把 stdin 帧转发给主实例并回写响应', async () => {
    server = new BridgeServer({
      infoPath,
      pipeName,
      handle: (message) => ({
        protocolVersion: BRIDGE_PROTOCOL_VERSION,
        requestId: (message as { requestId: string }).requestId,
        ok: true,
        data: { pong: true }
      })
    })
    await server.start()

    const io = createIo()
    await runNativeHost({ stdin: io.stdin, stdout: io.stdout, infoPath })

    send(io.stdin, { protocolVersion: 1, requestId: 'r1', type: 'PING' })

    const response = (await waitForFrame(io.frames)) as BridgeResponse
    expect(response).toMatchObject({ ok: true, requestId: 'r1', data: { pong: true } })
  })

  it('主程序未运行时返回 E_APP_NOT_RUNNING', async () => {
    const io = createIo()
    await runNativeHost({ stdin: io.stdin, stdout: io.stdout, infoPath })

    send(io.stdin, { protocolVersion: 1, requestId: 'r2', type: 'GET_MATCHES' })

    const response = (await waitForFrame(io.frames)) as BridgeResponse
    expect(response.ok).toBe(false)
    expect(response.error?.code).toBe('E_APP_NOT_RUNNING')
    expect(response.requestId).toBe('r2')
  })

  it('非法 JSON 帧返回 E_INVALID_MESSAGE', async () => {
    const io = createIo()
    await runNativeHost({ stdin: io.stdin, stdout: io.stdout, infoPath })

    const broken = new Uint8Array(4 + 3)
    new DataView(broken.buffer).setUint32(0, 3, true)
    broken.set(new TextEncoder().encode('{x}'), 4)
    io.stdin.write(Buffer.from(broken))

    const response = (await waitForFrame(io.frames)) as BridgeResponse
    expect(response.error?.code).toBe('E_INVALID_MESSAGE')
  })

  it('主实例响应超时返回 E_TIMEOUT', async () => {
    const holder: { socket: Socket | null } = { socket: null }
    const silent = createServer((socket) => {
      holder.socket = socket
      socket.on('data', () => undefined)
    })
    await new Promise<void>((resolve) => silent.listen(pipeName, resolve))
    try {
      await fs.writeFile(
        infoPath,
        JSON.stringify({ pipeName, protocolVersion: BRIDGE_PROTOCOL_VERSION, pid: 0 })
      )

      const io = createIo()
      await runNativeHost({
        stdin: io.stdin,
        stdout: io.stdout,
        infoPath,
        responseTimeoutMs: 30
      })

      send(io.stdin, { protocolVersion: 1, requestId: 'r3', type: 'PING' })

      const response = (await waitForFrame(io.frames)) as BridgeResponse
      expect(response.error?.code).toBe('E_TIMEOUT')
    } finally {
      holder.socket?.destroy()
      await new Promise<void>((resolve) => silent.close(() => resolve()))
    }
  })

  it('stdin 结束时退出进程', async () => {
    const exit = vi.fn()
    const io = createIo()
    await runNativeHost({ stdin: io.stdin, stdout: io.stdout, infoPath, exit })

    io.stdin.end()
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(exit).toHaveBeenCalledWith(0)
  })
})

describe('stdout 对齐帧', () => {
  it('让 Chrome 的首次读取正好消费掉 Electron 写入的 \\r\\n', () => {
    const primer = encodeStdoutAlignmentPrimer()
    // 模拟 Chrome：流 = Electron 的 \r\n + host 写出的内容。
    const stream = Buffer.concat([Buffer.from([0x0d, 0x0a]), primer])

    const length = stream.readUInt32LE(0)
    expect(length).toBe(primer.length - 2)

    const message = JSON.parse(stream.subarray(4, 4 + length).toString('utf8'))
    expect(message).toMatchObject({ protocolVersion: BRIDGE_PROTOCOL_VERSION, requestId: '' })

    // 对齐帧之后必须正好接上后续帧，不能多也不能少。
    expect(stream.length).toBe(4 + length)
  })
})
