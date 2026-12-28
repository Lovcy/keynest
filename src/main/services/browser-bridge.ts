import {
  BRIDGE_MATCH_ITEMS_LIMIT,
  BRIDGE_MAX_MESSAGES_PER_SECOND,
  BRIDGE_PROTOCOL_VERSION
} from '@shared/constants'
import { ERROR_MESSAGES } from '@shared/error-codes'
import type { ErrorCode } from '@shared/error-codes'
import {
  bridgeEnvelopeSchema,
  getFillDataPayloadSchema,
  getMatchesPayloadSchema,
  getTagsPayloadSchema,
  saveCredentialPayloadSchema
} from '@shared/schemas/bridge'
import { isSiteMatch, matchCredentials } from '@shared/site-matching'
import type {
  BridgeMatch,
  BridgeRequest,
  BridgeRequestType,
  BridgeResponse,
  FillDataResult,
  MatchesResult,
  PingResult,
  SaveCredentialPayload,
  SaveCredentialResult,
  TagsResult,
  VaultStatusResult
} from '@shared/types/bridge'
import type { Credential } from '@shared/types/vault'
import { BrowserSaveError } from './browser-save-bridge'
import type { SessionService } from './session'

export interface BrowserBridgeDeps {
  session: SessionService
  /** host 版本，用于 PING 返回。 */
  hostVersion: string
  now?: () => number
  maxMessagesPerSecond?: number
  /**
   * 把保存请求转给桌面端界面执行。未注入时写消息返回 E_APP_BUSY。
   * 失败时抛出 `BrowserSaveError`，由桥接映射为固定错误码。
   */
  save?: (payload: SaveCredentialPayload) => Promise<SaveCredentialResult>
}

export interface BrowserBridge {
  handle(message: unknown): BridgeResponse | Promise<BridgeResponse>
}

const REQUEST_TYPES: readonly BridgeRequestType[] = [
  'PING',
  'GET_VAULT_STATUS',
  'GET_MATCHES',
  'GET_FILL_DATA',
  'GET_TAGS',
  'SAVE_CREDENTIAL'
]

class RateLimiter {
  private timestamps: number[] = []

  constructor(
    private readonly limit: number,
    private readonly now: () => number,
    private readonly windowMs = 1000
  ) {}

  allow(): boolean {
    const current = this.now()
    this.timestamps = this.timestamps.filter((value) => current - value < this.windowMs)
    if (this.timestamps.length >= this.limit) return false
    this.timestamps.push(current)
    return true
  }
}

function fail(requestId: string, code: ErrorCode): BridgeResponse {
  return {
    protocolVersion: BRIDGE_PROTOCOL_VERSION,
    requestId,
    ok: false,
    error: { code, message: ERROR_MESSAGES[code] }
  }
}

function succeed<TData>(requestId: string, data: TData): BridgeResponse<TData> {
  return { protocolVersion: BRIDGE_PROTOCOL_VERSION, requestId, ok: true, data }
}

function toBridgeMatch(credential: Credential): BridgeMatch {
  const defaultItem = credential.items.find((item) => item.isDefault) ?? credential.items[0]
  // 默认项排在前，其余保持原顺序；摘要只含展示字段，不含密码、PIN、卡号与备注。
  const ordered = defaultItem
    ? [defaultItem, ...credential.items.filter((item) => item !== defaultItem)]
    : credential.items

  return {
    credentialId: credential.id,
    name: credential.name,
    type: credential.type,
    username: defaultItem?.username ?? '',
    itemCount: credential.items.length,
    items: ordered.slice(0, BRIDGE_MATCH_ITEMS_LIMIT).map((item) => ({
      itemId: item.id,
      name: item.name,
      username: item.username
    }))
  }
}

/**
 * 桥接消息分发：信封校验、协议版本、消息类型、限流与锁定门禁。
 * 只返回最小字段，不返回整个 payload。
 */
export function createBrowserBridge(deps: BrowserBridgeDeps): BrowserBridge {
  const now = deps.now ?? Date.now
  const limiter = new RateLimiter(deps.maxMessagesPerSecond ?? BRIDGE_MAX_MESSAGES_PER_SECOND, now)

  const handleGetMatches = (requestId: string, request: BridgeRequest): BridgeResponse => {
    const payload = deps.session.getUnlockedPayload()
    if (!payload) return fail(requestId, 'E_LOCKED')

    const parsed = getMatchesPayloadSchema.safeParse(request.payload)
    if (!parsed.success) return fail(requestId, 'E_INVALID_MESSAGE')

    const matches: MatchesResult = {
      matches: matchCredentials(payload.credentials, parsed.data.origin).map(toBridgeMatch)
    }
    return succeed(requestId, matches)
  }

  const handleGetFillData = (requestId: string, request: BridgeRequest): BridgeResponse => {
    const payload = deps.session.getUnlockedPayload()
    if (!payload) return fail(requestId, 'E_LOCKED')

    const parsed = getFillDataPayloadSchema.safeParse(request.payload)
    if (!parsed.success) return fail(requestId, 'E_INVALID_MESSAGE')

    const credential = payload.credentials.find((item) => item.id === parsed.data.credentialId)
    if (!credential) return fail(requestId, 'E_NOT_FOUND')
    // 站点校验：origin 是请求方自报字段，只能做一致性检查，但能挡住跨站取密。
    if (!isSiteMatch(credential.url, parsed.data.origin)) {
      return fail(requestId, 'E_INVALID_MESSAGE')
    }

    const item = parsed.data.itemId
      ? credential.items.find((candidate) => candidate.id === parsed.data.itemId)
      : (credential.items.find((candidate) => candidate.isDefault) ?? credential.items[0])
    if (!item) return fail(requestId, 'E_NOT_FOUND')

    const result: FillDataResult = {
      credentialName: credential.name,
      itemName: item.name,
      username: item.username,
      password: item.password
    }
    return succeed(requestId, result)
  }

  const handleGetTags = (requestId: string, request: BridgeRequest): BridgeResponse => {
    const payload = deps.session.getUnlockedPayload()
    if (!payload) return fail(requestId, 'E_LOCKED')

    const parsed = getTagsPayloadSchema.safeParse(request.payload)
    if (!parsed.success) return fail(requestId, 'E_INVALID_MESSAGE')

    const result: TagsResult = {
      tags: payload.tags.map((tag) => ({ id: tag.id, name: tag.name }))
    }
    return succeed(requestId, result)
  }

  const handleSaveCredential = async (
    requestId: string,
    request: BridgeRequest
  ): Promise<BridgeResponse> => {
    if (!deps.session.getUnlockedPayload()) return fail(requestId, 'E_LOCKED')

    const parsed = saveCredentialPayloadSchema.safeParse(request.payload)
    if (!parsed.success) return fail(requestId, 'E_INVALID_MESSAGE')

    if (!deps.save) return fail(requestId, 'E_APP_BUSY')

    try {
      const result = await deps.save(parsed.data)
      return succeed(requestId, result)
    } catch (error) {
      if (error instanceof BrowserSaveError) return fail(requestId, error.code)
      return fail(requestId, 'E_INTERNAL')
    }
  }

  return {
    handle(message) {
      const envelope = bridgeEnvelopeSchema.safeParse(message)
      if (!envelope.success) return fail('', 'E_INVALID_MESSAGE')

      const request = envelope.data as BridgeRequest
      if (request.protocolVersion !== BRIDGE_PROTOCOL_VERSION) {
        return fail(request.requestId, 'E_PROTOCOL_VERSION')
      }
      if (!REQUEST_TYPES.includes(request.type)) {
        return fail(request.requestId, 'E_UNKNOWN_TYPE')
      }
      if (!limiter.allow()) {
        return fail(request.requestId, 'E_RATE_LIMITED')
      }

      if (request.type === 'PING') {
        const result: PingResult = {
          protocolVersion: BRIDGE_PROTOCOL_VERSION,
          hostVersion: deps.hostVersion,
          appRunning: true
        }
        return succeed(request.requestId, result)
      }

      if (request.type === 'GET_VAULT_STATUS') {
        const snapshot = deps.session.getSession()
        const result: VaultStatusResult = {
          status: snapshot.status,
          vaultName: snapshot.vaultName
        }
        return succeed(request.requestId, result)
      }

      if (request.type === 'GET_MATCHES') return handleGetMatches(request.requestId, request)
      if (request.type === 'GET_TAGS') return handleGetTags(request.requestId, request)
      if (request.type === 'SAVE_CREDENTIAL') {
        return handleSaveCredential(request.requestId, request)
      }
      return handleGetFillData(request.requestId, request)
    }
  }
}
