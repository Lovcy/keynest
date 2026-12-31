import { describe, expect, it, vi } from 'vitest'
import type { BridgePort } from '../../../../extension/lib/bridge-client'
import { connectBridgePort } from '../../../../extension/lib/native-port'

type Listener = (message: unknown) => void

class FakePort implements BridgePort {
  disconnectListeners: Listener[] = []

  readonly onMessage = {
    addListener: (): void => {
      // 本用例不涉及消息方向。
    }
  }

  readonly onDisconnect = {
    addListener: (callback: Listener): void => {
      this.disconnectListeners.push(callback)
    }
  }

  postMessage = (): void => {
    // 本用例不涉及消息方向。
  }

  disconnect = (): void => {
    // 本用例不涉及主动断开。
  }

  emitDisconnect(): void {
    for (const listener of [...this.disconnectListeners]) listener(undefined)
  }
}

describe('connectBridgePort', () => {
  it('连接后立刻读一次 lastError，并原样返回端口', () => {
    const port = new FakePort()
    const connect = vi.fn(() => port)
    const readLastError = vi.fn()

    const result = connectBridgePort(connect, readLastError)('com.keynest.app.bridge')

    expect(result).toBe(port)
    expect(connect).toHaveBeenCalledWith('com.keynest.app.bridge')
    expect(readLastError).toHaveBeenCalledTimes(1)
  })

  it('端口断开时再读一次 lastError', () => {
    const port = new FakePort()
    const readLastError = vi.fn()

    connectBridgePort(() => port, readLastError)('com.keynest.app.bridge')
    port.emitDisconnect()

    expect(readLastError).toHaveBeenCalledTimes(2)
  })

  it('连接本身抛出的异常向上传递，不吞掉也不读 lastError', () => {
    const readLastError = vi.fn()
    const connect = (): BridgePort => {
      throw new Error('connectNative failed')
    }

    expect(() => connectBridgePort(connect, readLastError)('com.keynest.app.bridge')).toThrow(
      'connectNative failed'
    )
    expect(readLastError).not.toHaveBeenCalled()
  })

  it('每个端口各自注册断开监听', () => {
    const first = new FakePort()
    const second = new FakePort()
    const queue: FakePort[] = [first, second]
    const readLastError = vi.fn()
    const connect = vi.fn((): BridgePort => {
      const next = queue.shift()
      if (next === undefined) throw new Error('未预期的连接')
      return next
    })
    const connectNative = connectBridgePort(connect, readLastError)

    connectNative('com.keynest.app.bridge')
    connectNative('com.keynest.app.bridge')
    second.emitDisconnect()

    expect(first.disconnectListeners).toHaveLength(1)
    expect(second.disconnectListeners).toHaveLength(1)
    expect(readLastError).toHaveBeenCalledTimes(3)
  })
})
