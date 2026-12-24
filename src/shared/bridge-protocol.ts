/**
 * 桥接帧编解码：4 字节**小端**长度前缀 + UTF-8 JSON。
 *
 * 小端是 Chrome Native Messaging 的硬性要求（长度字段按主机本地字节序解析，Windows 为小端）。
 * host 与主实例之间的命名管道复用同一套帧格式，避免出现两种协议。
 *
 * 只依赖全局 TextEncoder/TextDecoder 与 Uint8Array，因此 src/shared 不引入 Node API，
 * 渲染进程打包同样可用。
 */
import { BRIDGE_MAX_MESSAGE_BYTES } from './constants'
import type { ErrorCode } from './error-codes'

const HEADER_BYTES = 4
/** Chrome 按主机本地字节序解析长度字段；Windows 为小端，这里显式写死。 */
const LITTLE_ENDIAN = true

export type BridgeFrameResult =
  { status: 'message'; message: unknown } | { status: 'error'; code: ErrorCode }

function concatBytes(left: Uint8Array, right: Uint8Array): Uint8Array {
  if (left.length === 0) return right
  const merged = new Uint8Array(left.length + right.length)
  merged.set(left, 0)
  merged.set(right, left.length)
  return merged
}

/** 把一条消息编码为帧；超过单帧上限时抛出 E_MESSAGE_TOO_LARGE。 */
export function encodeBridgeFrame(message: unknown): Uint8Array {
  const payload = new TextEncoder().encode(JSON.stringify(message))
  if (payload.length > BRIDGE_MAX_MESSAGE_BYTES) {
    throw new BridgeFrameError('E_MESSAGE_TOO_LARGE')
  }

  const frame = new Uint8Array(HEADER_BYTES + payload.length)
  new DataView(frame.buffer).setUint32(0, payload.length, LITTLE_ENDIAN)
  frame.set(payload, HEADER_BYTES)
  return frame
}

export class BridgeFrameError extends Error {
  readonly code: ErrorCode

  constructor(code: ErrorCode) {
    super(code)
    this.name = 'BridgeFrameError'
    this.code = code
  }
}

/** 增量解码器：持续 push 字节，返回已完成的帧。 */
export class BridgeFrameDecoder {
  private buffer: Uint8Array = new Uint8Array(0)
  private readonly decoder = new TextDecoder()

  push(chunk: Uint8Array): BridgeFrameResult[] {
    this.buffer = concatBytes(this.buffer, chunk)
    const results: BridgeFrameResult[] = []

    for (;;) {
      if (this.buffer.length < HEADER_BYTES) return results

      const length = new DataView(
        this.buffer.buffer,
        this.buffer.byteOffset,
        HEADER_BYTES
      ).getUint32(0, LITTLE_ENDIAN)

      if (length > BRIDGE_MAX_MESSAGE_BYTES) {
        // 长度非法时流已失步，丢弃缓冲并报告错误。
        this.buffer = new Uint8Array(0)
        results.push({ status: 'error', code: 'E_MESSAGE_TOO_LARGE' })
        return results
      }

      if (this.buffer.length < HEADER_BYTES + length) return results

      const payload = this.buffer.subarray(HEADER_BYTES, HEADER_BYTES + length)
      this.buffer = this.buffer.subarray(HEADER_BYTES + length)

      try {
        results.push({ status: 'message', message: JSON.parse(this.decoder.decode(payload)) })
      } catch {
        results.push({ status: 'error', code: 'E_INVALID_MESSAGE' })
      }
    }
  }

  /** 丢弃未完成的帧，用于连接关闭或协议失步。 */
  reset(): void {
    this.buffer = new Uint8Array(0)
  }
}
