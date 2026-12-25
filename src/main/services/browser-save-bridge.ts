import { randomUUID } from 'node:crypto'
import { BRIDGE_RESPONSE_TIMEOUT_MS } from '@shared/constants'
import type { ErrorCode } from '@shared/error-codes'
import type {
  BrowserSaveReply,
  BrowserSaveRequest,
  SaveCredentialPayload,
  SaveCredentialResult
} from '@shared/types/bridge'

export type { BrowserSaveReply, BrowserSaveRequest }

/** 委派失败：携带设计定义的固定错误码。 */
export class BrowserSaveError extends Error {
  readonly code: ErrorCode

  constructor(code: ErrorCode) {
    super(code)
    this.name = 'BrowserSaveError'
    this.code = code
  }
}

export interface BrowserSaveBridgeOptions {
  /** 向界面转发请求；没有可用界面时返回 false。 */
  send: (request: BrowserSaveRequest) => boolean
  timeoutMs?: number
}

interface PendingRequest {
  resolve: (result: SaveCredentialResult) => void
  reject: (error: BrowserSaveError) => void
  timer: ReturnType<typeof setTimeout>
}

/**
 * 主进程与桌面端界面之间的保存委派。
 *
 * 界面是密码库的唯一写入者，因此桥接写消息不在主进程落盘，而是转发给界面
 * 合并并保存，再按 `correlationId` 收回结果。超时、界面不可达与锁定都会
 * 以固定错误码失败，不返回部分数据。
 */
export class BrowserSaveBridge {
  private readonly pending = new Map<string, PendingRequest>()
  private readonly timeoutMs: number

  constructor(private readonly options: BrowserSaveBridgeOptions) {
    this.timeoutMs = options.timeoutMs ?? BRIDGE_RESPONSE_TIMEOUT_MS
  }

  /** 等待中的请求数量，便于测试与诊断。 */
  get pendingCount(): number {
    return this.pending.size
  }

  async delegate(payload: SaveCredentialPayload): Promise<SaveCredentialResult> {
    const correlationId = randomUUID()
    if (!this.options.send({ correlationId, payload })) {
      throw new BrowserSaveError('E_APP_BUSY')
    }

    return new Promise<SaveCredentialResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(correlationId)
        reject(new BrowserSaveError('E_TIMEOUT'))
      }, this.timeoutMs)
      this.pending.set(correlationId, { resolve, reject, timer })
    })
  }

  /** 处理界面回执；`correlationId` 未知时返回 false。 */
  reply(reply: BrowserSaveReply): boolean {
    const pending = this.pending.get(reply.correlationId)
    if (!pending) return false

    clearTimeout(pending.timer)
    this.pending.delete(reply.correlationId)

    if (reply.errorCode) {
      pending.reject(new BrowserSaveError(reply.errorCode))
      return true
    }
    if (reply.result) {
      pending.resolve(reply.result)
      return true
    }
    pending.reject(new BrowserSaveError('E_INTERNAL'))
    return true
  }

  /** 锁定或关闭时立即失败所有等待中的请求，不等到超时。 */
  failAll(code: ErrorCode): void {
    for (const [correlationId, pending] of this.pending) {
      clearTimeout(pending.timer)
      pending.reject(new BrowserSaveError(code))
      this.pending.delete(correlationId)
    }
  }
}
