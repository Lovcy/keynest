import { describe, expect, it } from 'vitest'
import type { SaveCredentialPayload } from '@shared/types/bridge'
import {
  BrowserSaveBridge,
  BrowserSaveError,
  type BrowserSaveRequest
} from '../../../main/services/browser-save-bridge'

const PAYLOAD: SaveCredentialPayload = {
  name: '新站点',
  type: 'website',
  username: 'new@example.test',
  password: '001234',
  url: 'https://new.test',
  tagNames: []
}

function createBridge(options: {
  timeoutMs?: number
  send?: (request: BrowserSaveRequest) => boolean
}) {
  const requests: BrowserSaveRequest[] = []
  const bridge = new BrowserSaveBridge({
    timeoutMs: options.timeoutMs ?? 1_000,
    send: (request) => {
      requests.push(request)
      return options.send ? options.send(request) : true
    }
  })
  return { bridge, requests }
}

describe('BrowserSaveBridge', () => {
  it('转发请求并按 correlationId 收回结果', async () => {
    const { bridge, requests } = createBridge({})
    const pending = bridge.delegate(PAYLOAD)

    expect(requests).toHaveLength(1)
    expect(requests[0]?.payload).toEqual(PAYLOAD)

    expect(
      bridge.reply({
        correlationId: requests[0]!.correlationId,
        result: { outcome: 'merged', credentialId: 'c1' }
      })
    ).toBe(true)

    await expect(pending).resolves.toEqual({ outcome: 'merged', credentialId: 'c1' })
    expect(bridge.pendingCount).toBe(0)
  })

  it('界面不可达时返回 E_APP_BUSY', async () => {
    const { bridge } = createBridge({ send: () => false })

    await expect(bridge.delegate(PAYLOAD)).rejects.toMatchObject({ code: 'E_APP_BUSY' })
    expect(bridge.pendingCount).toBe(0)
  })

  it('界面未在限定时间内回执时返回 E_TIMEOUT', async () => {
    const { bridge } = createBridge({ timeoutMs: 20 })

    await expect(bridge.delegate(PAYLOAD)).rejects.toMatchObject({ code: 'E_TIMEOUT' })
    expect(bridge.pendingCount).toBe(0)
  })

  it('回执携带错误码时按该错误码失败', async () => {
    const { bridge, requests } = createBridge({})
    const pending = bridge.delegate(PAYLOAD)

    bridge.reply({
      correlationId: requests[0]!.correlationId,
      errorCode: 'E_ACCOUNT_EXISTS'
    })

    await expect(pending).rejects.toMatchObject({ code: 'E_ACCOUNT_EXISTS' })
  })

  it('回执既无结果也无错误码时返回 E_INTERNAL', async () => {
    const { bridge, requests } = createBridge({})
    const pending = bridge.delegate(PAYLOAD)

    bridge.reply({ correlationId: requests[0]!.correlationId })

    await expect(pending).rejects.toMatchObject({ code: 'E_INTERNAL' })
  })

  it('未知 correlationId 的回执被忽略', () => {
    const { bridge } = createBridge({})
    expect(
      bridge.reply({ correlationId: 'missing', result: { outcome: 'created', credentialId: 'c' } })
    ).toBe(false)
  })

  it('锁定或关闭时立即失败所有等待中的请求', async () => {
    const { bridge, requests } = createBridge({ timeoutMs: 5_000 })
    const first = bridge.delegate(PAYLOAD)
    const second = bridge.delegate(PAYLOAD)
    expect(requests).toHaveLength(2)

    bridge.failAll('E_LOCKED')

    await expect(first).rejects.toMatchObject({ code: 'E_LOCKED' })
    await expect(second).rejects.toMatchObject({ code: 'E_LOCKED' })
    expect(bridge.pendingCount).toBe(0)
  })

  it('失败后的回执不再生效', async () => {
    const { bridge, requests } = createBridge({ timeoutMs: 5_000 })
    const pending = bridge.delegate(PAYLOAD)

    bridge.failAll('E_LOCKED')
    await expect(pending).rejects.toBeInstanceOf(BrowserSaveError)

    expect(
      bridge.reply({
        correlationId: requests[0]!.correlationId,
        result: { outcome: 'created', credentialId: 'c' }
      })
    ).toBe(false)
  })

  it('超时后不再接受该请求的回执', async () => {
    const { bridge, requests } = createBridge({ timeoutMs: 20 })
    const pending = bridge.delegate(PAYLOAD)

    await expect(pending).rejects.toMatchObject({ code: 'E_TIMEOUT' })
    expect(
      bridge.reply({
        correlationId: requests[0]!.correlationId,
        result: { outcome: 'created', credentialId: 'c' }
      })
    ).toBe(false)
  })
})

describe('BrowserSaveError', () => {
  it('携带固定错误码', () => {
    const error = new BrowserSaveError('E_APP_BUSY')
    expect(error).toBeInstanceOf(Error)
    expect(error.code).toBe('E_APP_BUSY')
    expect(error.name).toBe('BrowserSaveError')
  })
})
