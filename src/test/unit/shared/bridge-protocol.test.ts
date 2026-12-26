import { describe, expect, it } from 'vitest'
import { BRIDGE_MAX_MESSAGE_BYTES } from '@shared/constants'
import { BridgeFrameDecoder, BridgeFrameError, encodeBridgeFrame } from '@shared/bridge-protocol'
import { saveCredentialPayloadSchema } from '@shared/schemas/bridge'

function frameOf(length: number): Uint8Array {
  const frame = new Uint8Array(4 + length)
  new DataView(frame.buffer).setUint32(0, length, true)
  return frame
}

describe('encodeBridgeFrame', () => {
  it('编码为 4 字节小端长度前缀加 UTF-8 JSON', () => {
    const frame = encodeBridgeFrame({ type: 'PING' })
    const length = new DataView(frame.buffer).getUint32(0, true)
    expect(length).toBe(frame.length - 4)
    expect(new TextDecoder().decode(frame.subarray(4))).toBe('{"type":"PING"}')
  })

  it('长度字段按 Chrome 要求的小端写入', () => {
    const frame = encodeBridgeFrame({ type: 'PING' })
    // {"type":"PING"} 共 15 字节，小端应为 0f 00 00 00。
    expect(Array.from(frame.subarray(0, 4))).toEqual([15, 0, 0, 0])
  })

  it('中文按 UTF-8 编码', () => {
    const frame = encodeBridgeFrame({ name: '钥匣' })
    const payload = new TextDecoder().decode(frame.subarray(4))
    expect(JSON.parse(payload)).toEqual({ name: '钥匣' })
  })

  it('超过单帧上限时抛出 E_MESSAGE_TOO_LARGE', () => {
    expect(() => encodeBridgeFrame({ data: 'x'.repeat(BRIDGE_MAX_MESSAGE_BYTES) })).toThrowError(
      BridgeFrameError
    )
  })
})

describe('BridgeFrameDecoder', () => {
  it('解出完整帧', () => {
    const decoder = new BridgeFrameDecoder()
    const results = decoder.push(encodeBridgeFrame({ type: 'PING' }))
    expect(results).toEqual([{ status: 'message', message: { type: 'PING' } }])
  })

  it('一次 push 可解出多帧', () => {
    const decoder = new BridgeFrameDecoder()
    const merged = new Uint8Array(
      encodeBridgeFrame({ id: 1 }).length + encodeBridgeFrame({ id: 2 }).length
    )
    merged.set(encodeBridgeFrame({ id: 1 }), 0)
    merged.set(encodeBridgeFrame({ id: 2 }), encodeBridgeFrame({ id: 1 }).length)

    expect(decoder.push(merged)).toEqual([
      { status: 'message', message: { id: 1 } },
      { status: 'message', message: { id: 2 } }
    ])
  })

  it('分片到达时等待下一片', () => {
    const decoder = new BridgeFrameDecoder()
    const frame = encodeBridgeFrame({ type: 'GET_MATCHES' })

    expect(decoder.push(frame.subarray(0, 2))).toEqual([])
    expect(decoder.push(frame.subarray(2, 6))).toEqual([])
    expect(decoder.push(frame.subarray(6))).toEqual([
      { status: 'message', message: { type: 'GET_MATCHES' } }
    ])
  })

  it('非法 JSON 返回 E_INVALID_MESSAGE 且不影响后续帧', () => {
    const decoder = new BridgeFrameDecoder()
    const broken = new Uint8Array(4 + 3)
    new DataView(broken.buffer).setUint32(0, 3, true)
    broken.set(new TextEncoder().encode('{x}'), 4)

    const results = decoder.push(
      (() => {
        const merged = new Uint8Array(broken.length + encodeBridgeFrame({ ok: 1 }).length)
        merged.set(broken, 0)
        merged.set(encodeBridgeFrame({ ok: 1 }), broken.length)
        return merged
      })()
    )

    expect(results).toEqual([
      { status: 'error', code: 'E_INVALID_MESSAGE' },
      { status: 'message', message: { ok: 1 } }
    ])
  })

  it('长度超过上限时丢弃缓冲并返回 E_MESSAGE_TOO_LARGE', () => {
    const decoder = new BridgeFrameDecoder()
    expect(decoder.push(frameOf(BRIDGE_MAX_MESSAGE_BYTES + 1))).toEqual([
      { status: 'error', code: 'E_MESSAGE_TOO_LARGE' }
    ])
    expect(decoder.push(encodeBridgeFrame({ ok: 1 }))).toEqual([
      { status: 'message', message: { ok: 1 } }
    ])
  })

  it('reset 丢弃未完成的帧', () => {
    const decoder = new BridgeFrameDecoder()
    const frame = encodeBridgeFrame({ type: 'PING' })
    expect(decoder.push(frame.subarray(0, 3))).toEqual([])
    decoder.reset()
    expect(decoder.push(frame)).toEqual([{ status: 'message', message: { type: 'PING' } }])
  })
})

describe('saveCredentialPayloadSchema', () => {
  const valid = {
    name: '例站',
    type: 'website',
    username: 'user@example.test',
    password: '001234',
    url: 'https://example.test',
    tagNames: ['工作']
  }

  it('接受合法 payload', () => {
    expect(saveCredentialPayloadSchema.safeParse(valid).success).toBe(true)
  })

  it('缺少名称时失败', () => {
    const rest: Record<string, unknown> = { ...valid }
    delete rest.name
    expect(saveCredentialPayloadSchema.safeParse(rest).success).toBe(false)
  })

  it('名称或用户名为空白时失败', () => {
    expect(saveCredentialPayloadSchema.safeParse({ ...valid, name: '   ' }).success).toBe(false)
    expect(saveCredentialPayloadSchema.safeParse({ ...valid, username: '' }).success).toBe(false)
  })

  it('密码允许为空且保留原始字符串', () => {
    const parsed = saveCredentialPayloadSchema.safeParse({ ...valid, password: '' })
    expect(parsed.success).toBe(true)

    const spaced = saveCredentialPayloadSchema.safeParse({ ...valid, password: '  001234  ' })
    expect(spaced.success).toBe(true)
    if (spaced.success) expect(spaced.data.password).toBe('  001234  ')
  })

  it('站点 URL 与标签可选', () => {
    const parsed = saveCredentialPayloadSchema.safeParse({
      ...valid,
      url: '',
      tagNames: []
    })
    expect(parsed.success).toBe(true)
  })

  it('未知字段导致失败', () => {
    expect(saveCredentialPayloadSchema.safeParse({ ...valid, extra: 'x' }).success).toBe(false)
  })

  it('非法凭据类型导致失败', () => {
    expect(saveCredentialPayloadSchema.safeParse({ ...valid, type: 'social' }).success).toBe(false)
  })

  it('非法网址导致失败', () => {
    expect(
      saveCredentialPayloadSchema.safeParse({ ...valid, url: 'javascript:alert(1)' }).success
    ).toBe(false)
    expect(
      saveCredentialPayloadSchema.safeParse({ ...valid, url: 'ftp://example.test' }).success
    ).toBe(false)
  })

  it('标签名称超长导致失败', () => {
    expect(
      saveCredentialPayloadSchema.safeParse({ ...valid, tagNames: ['x'.repeat(33)] }).success
    ).toBe(false)
  })
})
