import { describe, expect, it, vi } from 'vitest'
import { BRIDGE_PROTOCOL_VERSION } from '@shared/constants'
import type { BridgeRequest } from '@shared/types/bridge'
import { createBridgeClient, type BridgePort } from '../../../../extension/lib/bridge-client'

type Listener = (message: unknown) => void

class FakePort implements BridgePort {
  posted: unknown[] = []
  disconnectCalls = 0
  messageListeners: Listener[] = []
  disconnectListeners: Listener[] = []

  readonly onMessage = {
    addListener: (callback: Listener): void => {
      this.messageListeners.push(callback)
    }
  }

  readonly onDisconnect = {
    addListener: (callback: Listener): void => {
      this.disconnectListeners.push(callback)
    }
  }

  postMessage = (message: unknown): void => {
    this.posted.push(message)
  }

  disconnect = (): void => {
    this.disconnectCalls += 1
  }

  emit(message: unknown): void {
    for (const listener of [...this.messageListeners]) listener(message)
  }

  emitDisconnect(): void {
    for (const listener of [...this.disconnectListeners]) listener(undefined)
  }

  sentRequest(): BridgeRequest {
    return this.posted[this.posted.length - 1] as BridgeRequest
  }
}

function respond(port: FakePort, overrides: Record<string, unknown> = {}): void {
  const request = port.sentRequest()
  port.emit({
    protocolVersion: BRIDGE_PROTOCOL_VERSION,
    requestId: request.requestId,
    ok: true,
    data: { appRunning: true },
    ...overrides
  })
}

describe('createBridgeClient', () => {
  it('正常往返并复用同一端口', async () => {
    const port = new FakePort()
    const connectNative = vi.fn(() => port)
    const client = createBridgeClient({ connectNative })

    const first = client.request('PING')
    respond(port)
    await expect(first).resolves.toEqual({ ok: true, data: { appRunning: true } })

    const second = client.request('GET_VAULT_STATUS')
    respond(port, { data: { status: 'unlocked', vaultName: '示例' } })
    await expect(second).resolves.toEqual({
      ok: true,
      data: { status: 'unlocked', vaultName: '示例' }
    })

    expect(connectNative).toHaveBeenCalledTimes(1)
    expect(port.posted).toHaveLength(2)
  })

  it('请求信封带协议版本、requestId 与类型', () => {
    const port = new FakePort()
    const client = createBridgeClient({ connectNative: () => port })

    void client.request('GET_MATCHES', { origin: 'https://example.com' })

    const sent = port.sentRequest()
    expect(sent.protocolVersion).toBe(BRIDGE_PROTOCOL_VERSION)
    expect(typeof sent.requestId).toBe('string')
    expect(sent.type).toBe('GET_MATCHES')
    expect(sent.payload).toEqual({ origin: 'https://example.com' })
  })

  it('requestId 不匹配的响应被丢弃', async () => {
    const port = new FakePort()
    const client = createBridgeClient({ connectNative: () => port })

    const result = client.request('PING')
    port.emit({
      protocolVersion: BRIDGE_PROTOCOL_VERSION,
      requestId: 'someone-else',
      ok: false,
      error: { code: 'E_INTERNAL', message: '不该出现' }
    })
    respond(port)

    await expect(result).resolves.toEqual({ ok: true, data: { appRunning: true } })
  })

  it('协议版本不匹配返回 E_PROTOCOL_VERSION', async () => {
    const port = new FakePort()
    const client = createBridgeClient({ connectNative: () => port })

    const result = client.request('PING')
    respond(port, { protocolVersion: BRIDGE_PROTOCOL_VERSION + 1 })

    await expect(result).resolves.toMatchObject({
      ok: false,
      error: { code: 'E_PROTOCOL_VERSION' }
    })
  })

  it('宿主返回错误时透出固定错误码', async () => {
    const port = new FakePort()
    const client = createBridgeClient({ connectNative: () => port })

    const result = client.request('GET_MATCHES')
    respond(port, { ok: false, error: { code: 'E_LOCKED', message: '密码库已锁定，请先解锁' } })

    await expect(result).resolves.toEqual({
      ok: false,
      error: { code: 'E_LOCKED', message: '密码库已锁定，请先解锁' }
    })
  })

  it('超时返回 E_TIMEOUT', async () => {
    const port = new FakePort()
    const client = createBridgeClient({ connectNative: () => port, timeoutMs: 5 })

    await expect(client.request('PING')).resolves.toMatchObject({
      ok: false,
      error: { code: 'E_TIMEOUT' }
    })
  })

  it('端口断开时等待中的请求返回 E_APP_NOT_RUNNING', async () => {
    const port = new FakePort()
    const client = createBridgeClient({ connectNative: () => port })

    const result = client.request('PING')
    port.emitDisconnect()

    await expect(result).resolves.toMatchObject({
      ok: false,
      error: { code: 'E_APP_NOT_RUNNING' }
    })
  })

  it('connectNative 抛错时返回 E_APP_NOT_RUNNING', async () => {
    const client = createBridgeClient({
      connectNative: () => {
        throw new Error('host not installed')
      }
    })

    await expect(client.request('PING')).resolves.toMatchObject({
      ok: false,
      error: { code: 'E_APP_NOT_RUNNING' }
    })
  })

  it('postMessage 抛错时关闭端口并返回 E_APP_NOT_RUNNING', async () => {
    const port = new FakePort()
    port.postMessage = () => {
      throw new Error('port closed')
    }
    const client = createBridgeClient({ connectNative: () => port })

    await expect(client.request('PING')).resolves.toMatchObject({
      ok: false,
      error: { code: 'E_APP_NOT_RUNNING' }
    })
    expect(port.disconnectCalls).toBe(1)
  })

  it('忽略格式不正确的消息', async () => {
    const port = new FakePort()
    const client = createBridgeClient({ connectNative: () => port, timeoutMs: 5 })

    const result = client.request('PING')
    port.emit(null)
    port.emit('not-an-object')
    port.emit({ requestId: 1 })

    await expect(result).resolves.toMatchObject({ ok: false, error: { code: 'E_TIMEOUT' } })
  })

  it('dispose 后重新连接端口', async () => {
    const first = new FakePort()
    const second = new FakePort()
    const connectNative = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second)
    const client = createBridgeClient({ connectNative })

    const before = client.request('PING')
    respond(first)
    await before

    client.dispose()
    expect(first.disconnectCalls).toBe(1)

    const result = client.request('PING')
    expect(connectNative).toHaveBeenCalledTimes(2)
    respond(second)
    await expect(result).resolves.toEqual({ ok: true, data: { appRunning: true } })
  })
})
