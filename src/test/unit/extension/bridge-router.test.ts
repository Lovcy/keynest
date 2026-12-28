import { describe, expect, it, vi } from 'vitest'
import type { BridgeRequestType } from '@shared/types/bridge'
import type { BridgeClient } from '../../../../extension/lib/bridge-client'
import {
  INLINE_FILL_MESSAGE,
  INLINE_MATCHES_MESSAGE,
  handleInlineMessage,
  parseInlineRequest
} from '../../../../extension/lib/bridge-router'

function createClient() {
  const calls: { type: BridgeRequestType; payload: unknown }[] = []
  const client: BridgeClient = {
    request: async <T>(type: BridgeRequestType, payload?: unknown) => {
      calls.push({ type, payload })
      return { ok: true, data: { matches: [] } as unknown as T }
    },
    dispose: () => undefined
  }
  return { client, calls }
}

describe('parseInlineRequest', () => {
  it('接受匹配请求', () => {
    expect(
      parseInlineRequest({ type: INLINE_MATCHES_MESSAGE, origin: 'https://example.com' })
    ).toEqual({ type: INLINE_MATCHES_MESSAGE, origin: 'https://example.com' })
  })

  it('接受填充请求与账号项', () => {
    expect(
      parseInlineRequest({
        type: INLINE_FILL_MESSAGE,
        origin: 'https://example.com',
        credentialId: 'c1',
        itemId: 'i1'
      })
    ).toEqual({
      type: INLINE_FILL_MESSAGE,
      origin: 'https://example.com',
      credentialId: 'c1',
      itemId: 'i1'
    })
  })

  it('拒绝缺少 origin 或 credentialId 的消息', () => {
    expect(parseInlineRequest({ type: INLINE_MATCHES_MESSAGE })).toBeNull()
    expect(parseInlineRequest({ type: INLINE_FILL_MESSAGE, origin: 'https://a.test' })).toBeNull()
    expect(parseInlineRequest({ type: INLINE_MATCHES_MESSAGE, origin: '' })).toBeNull()
  })

  it('拒绝未知类型', () => {
    expect(parseInlineRequest({ type: 'SOMETHING_ELSE', origin: 'https://a.test' })).toBeNull()
    expect(parseInlineRequest(null)).toBeNull()
  })
})

describe('handleInlineMessage', () => {
  it('匹配请求转发为 GET_MATCHES', async () => {
    const { client, calls } = createClient()

    await handleInlineMessage(
      { type: INLINE_MATCHES_MESSAGE, origin: 'https://example.com' },
      client
    )

    expect(calls).toEqual([{ type: 'GET_MATCHES', payload: { origin: 'https://example.com' } }])
  })

  it('填充请求转发为 GET_FILL_DATA 并带上 origin', async () => {
    const { client, calls } = createClient()

    await handleInlineMessage(
      {
        type: INLINE_FILL_MESSAGE,
        origin: 'https://example.com',
        credentialId: 'c1',
        itemId: 'i1'
      },
      client
    )

    expect(calls).toEqual([
      {
        type: 'GET_FILL_DATA',
        payload: { origin: 'https://example.com', credentialId: 'c1', itemId: 'i1' }
      }
    ])
  })

  it('非本模块消息返回 null，不调用桥接', async () => {
    const { client, calls } = createClient()
    const spy = vi.spyOn(client, 'request')

    const result = await handleInlineMessage({ type: 'PING' }, client)

    expect(result).toBeNull()
    expect(spy).not.toHaveBeenCalled()
    expect(calls).toHaveLength(0)
  })
})
