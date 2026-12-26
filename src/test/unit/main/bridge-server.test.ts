import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { createConnection, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BRIDGE_PROTOCOL_VERSION } from '@shared/constants'
import { BridgeFrameDecoder, encodeBridgeFrame } from '@shared/bridge-protocol'
import type { BridgeResponse } from '@shared/types/bridge'
import {
  BridgeServer,
  bridgeInfoPath,
  resolveBridgeInfoPath
} from '../../../main/services/bridge-server'

let directory: string
let infoPath: string
let pipeName: string
let server: BridgeServer | null = null
let socket: Socket | null = null

function connect(path: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const client = createConnection(path, () => resolve(client))
    client.once('error', reject)
  })
}

function receive(socket: Socket): Promise<unknown> {
  return new Promise((resolve) => {
    const decoder = new BridgeFrameDecoder()
    socket.on('data', (chunk: Buffer) => {
      for (const result of decoder.push(chunk)) {
        if (result.status === 'message') resolve(result.message)
      }
    })
  })
}

async function exchange(socket: Socket, message: unknown): Promise<BridgeResponse> {
  const received = receive(socket)
  socket.write(Buffer.from(encodeBridgeFrame(message)))
  return (await received) as BridgeResponse
}

function receiveAll(socket: Socket, count: number): Promise<unknown[]> {
  return new Promise((resolve) => {
    const decoder = new BridgeFrameDecoder()
    const messages: unknown[] = []
    socket.on('data', (chunk: Buffer) => {
      for (const result of decoder.push(chunk)) {
        if (result.status === 'message') {
          messages.push(result.message)
          if (messages.length === count) resolve(messages)
        }
      }
    })
  })
}

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'keynest-bridge-'))
  infoPath = bridgeInfoPath(directory)
  pipeName =
    process.platform === 'win32'
      ? `\\\\.\\pipe\\keynest-test-${randomUUID()}`
      : join(directory, `bridge-${randomUUID()}.sock`)
})

afterEach(async () => {
  socket?.destroy()
  socket = null
  await server?.stop()
  server = null
  await fs.rm(directory, { recursive: true, force: true })
})

describe('BridgeServer', () => {
  it('启动后写入 bridge.json 并响应桥接帧', async () => {
    server = new BridgeServer({
      infoPath,
      pipeName,
      handle: (message) => ({
        protocolVersion: BRIDGE_PROTOCOL_VERSION,
        requestId: String((message as { requestId?: string }).requestId ?? ''),
        ok: true,
        data: { echoed: true }
      })
    })
    await server.start()

    const info = JSON.parse(await fs.readFile(infoPath, 'utf8'))
    expect(info).toMatchObject({ pipeName, protocolVersion: BRIDGE_PROTOCOL_VERSION })
    expect(typeof info.pid).toBe('number')

    socket = await connect(pipeName)
    const response = await exchange(socket, { protocolVersion: 1, requestId: 'r1', type: 'PING' })
    expect(response).toMatchObject({ ok: true, requestId: 'r1', data: { echoed: true } })
  })

  it('非法 JSON 帧返回 E_INVALID_MESSAGE', async () => {
    server = new BridgeServer({
      infoPath,
      pipeName,
      handle: () => ({
        protocolVersion: BRIDGE_PROTOCOL_VERSION,
        requestId: 'unused',
        ok: true
      })
    })
    await server.start()

    socket = await connect(pipeName)
    const received = receive(socket)
    const broken = new Uint8Array(4 + 3)
    new DataView(broken.buffer).setUint32(0, 3, true)
    broken.set(new TextEncoder().encode('{x}'), 4)
    socket.write(Buffer.from(broken))

    const response = (await received) as BridgeResponse
    expect(response.ok).toBe(false)
    expect(response.error?.code).toBe('E_INVALID_MESSAGE')
  })

  it('支持异步 handle 并返回其响应', async () => {
    server = new BridgeServer({
      infoPath,
      pipeName,
      handle: async (message) => {
        await new Promise((resolve) => setTimeout(resolve, 10))
        return {
          protocolVersion: BRIDGE_PROTOCOL_VERSION,
          requestId: String((message as { requestId?: string }).requestId ?? ''),
          ok: true,
          data: { async: true }
        }
      }
    })
    await server.start()

    socket = await connect(pipeName)
    const response = await exchange(socket, {
      protocolVersion: 1,
      requestId: 'async-1',
      type: 'SAVE_CREDENTIAL'
    })
    expect(response).toMatchObject({ ok: true, requestId: 'async-1', data: { async: true } })
  })

  it('同一连接上的帧按到达顺序串行处理', async () => {
    const order: string[] = []
    server = new BridgeServer({
      infoPath,
      pipeName,
      handle: async (message) => {
        const requestId = String((message as { requestId?: string }).requestId ?? '')
        order.push(`start:${requestId}`)
        if (requestId === 'slow') {
          await new Promise((resolve) => setTimeout(resolve, 30))
        }
        order.push(`end:${requestId}`)
        return { protocolVersion: BRIDGE_PROTOCOL_VERSION, requestId, ok: true }
      }
    })
    await server.start()

    socket = await connect(pipeName)
    const received = receiveAll(socket, 2)
    socket.write(
      Buffer.from(
        encodeBridgeFrame({ protocolVersion: 1, requestId: 'slow', type: 'SAVE_CREDENTIAL' })
      )
    )
    socket.write(
      Buffer.from(encodeBridgeFrame({ protocolVersion: 1, requestId: 'fast', type: 'PING' }))
    )

    const responses = (await received) as BridgeResponse[]
    expect(responses.map((item) => item.requestId)).toEqual(['slow', 'fast'])
    expect(order).toEqual(['start:slow', 'end:slow', 'start:fast', 'end:fast'])
  })

  it('handle 抛出异常时返回 E_INTERNAL 且不影响后续帧', async () => {
    server = new BridgeServer({
      infoPath,
      pipeName,
      handle: (message) => {
        if ((message as { type?: string }).type === 'BOOM') throw new Error('boom')
        return {
          protocolVersion: BRIDGE_PROTOCOL_VERSION,
          requestId: String((message as { requestId?: string }).requestId ?? ''),
          ok: true
        }
      }
    })
    await server.start()

    socket = await connect(pipeName)
    const received = receiveAll(socket, 2)
    socket.write(
      Buffer.from(encodeBridgeFrame({ protocolVersion: 1, requestId: 'x', type: 'BOOM' }))
    )
    socket.write(
      Buffer.from(encodeBridgeFrame({ protocolVersion: 1, requestId: 'y', type: 'PING' }))
    )

    const responses = (await received) as BridgeResponse[]
    expect(responses[0]?.error?.code).toBe('E_INTERNAL')
    expect(responses[1]).toMatchObject({ ok: true, requestId: 'y' })
  })

  it('停止后删除 bridge.json 并关闭管道', async () => {
    server = new BridgeServer({
      infoPath,
      pipeName,
      handle: () => ({ protocolVersion: BRIDGE_PROTOCOL_VERSION, requestId: '', ok: true })
    })
    await server.start()
    await server.stop()
    server = null

    await expect(fs.stat(infoPath)).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(connect(pipeName)).rejects.toBeTruthy()
  })

  it('停止时删除连接信息文件即使文件已被外部移除', async () => {
    server = new BridgeServer({
      infoPath,
      pipeName,
      handle: () => ({ protocolVersion: BRIDGE_PROTOCOL_VERSION, requestId: '', ok: true })
    })
    await server.start()
    await fs.unlink(infoPath)

    await expect(server.stop()).resolves.toBeUndefined()
    server = null
  })
})

describe('resolveBridgeInfoPath', () => {
  it('默认使用 <userData>/bridge.json', () => {
    expect(resolveBridgeInfoPath('C:/userData', {})).toBe(bridgeInfoPath('C:/userData'))
  })

  it('环境变量覆盖路径', () => {
    expect(
      resolveBridgeInfoPath('C:/userData', { KEYNEST_BRIDGE_INFO_PATH: 'C:/tmp/bridge.json' })
    ).toBe('C:/tmp/bridge.json')
  })

  it('空字符串不覆盖', () => {
    expect(resolveBridgeInfoPath('C:/userData', { KEYNEST_BRIDGE_INFO_PATH: '' })).toBe(
      bridgeInfoPath('C:/userData')
    )
  })
})
