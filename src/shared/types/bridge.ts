import type { ErrorCode } from '../error-codes'
import type { CredentialType } from './vault'

/** 桥接消息类型；`SAVE_CREDENTIAL` 是唯一的写消息，其余为只读。 */
export type BridgeRequestType =
  'PING' | 'GET_VAULT_STATUS' | 'GET_MATCHES' | 'GET_FILL_DATA' | 'GET_TAGS' | 'SAVE_CREDENTIAL'

export const BRIDGE_REQUEST_TYPES: readonly BridgeRequestType[] = [
  'PING',
  'GET_VAULT_STATUS',
  'GET_MATCHES',
  'GET_FILL_DATA',
  'GET_TAGS',
  'SAVE_CREDENTIAL'
]

/** 浏览器发来的请求信封。payload 由 type 决定，主进程逐类型校验。 */
export interface BridgeRequest {
  protocolVersion: number
  requestId: string
  type: BridgeRequestType
  payload?: unknown
}

/** 桥接错误只包含固定错误码与固定文案，不回显消息内容。 */
export interface BridgeError {
  code: ErrorCode
  message: string
}

export interface BridgeResponse<TData = unknown> {
  protocolVersion: number
  requestId: string
  ok: boolean
  data?: TData
  error?: BridgeError
}

export interface PingResult {
  protocolVersion: number
  hostVersion: string
  appRunning: boolean
}

/** 会话状态摘要；不含文件路径。 */
export interface VaultStatusResult {
  status: 'boot' | 'welcome' | 'locked' | 'unlocked'
  vaultName: string | null
}

/** 账号项摘要；不含密码、PIN、卡号、备注与密码历史。 */
export interface BridgeMatchItem {
  itemId: string
  name: string
  username: string
}

/** 匹配到的凭据摘要；不含密码、PIN、卡号、备注与密码历史。 */
export interface BridgeMatch {
  credentialId: string
  name: string
  type: CredentialType
  username: string
  itemCount: number
  /** 账号项摘要，最多 `BRIDGE_MATCH_ITEMS_LIMIT` 条；超出部分由 itemCount 体现。 */
  items: BridgeMatchItem[]
}

export interface MatchesResult {
  matches: BridgeMatch[]
}

/** 用户选定凭据后的最小填充字段。 */
export interface FillDataResult {
  credentialName: string
  itemName: string
  username: string
  password: string
}

export interface GetMatchesPayload {
  origin: string
}

export interface GetFillDataPayload {
  credentialId: string
  itemId?: string
  /** 发起请求的页面 origin；主进程据此复核站点匹配。 */
  origin: string
}

/** 标签摘要；只含标签 id 与名称，不含任何凭据内容。 */
export interface TagSummary {
  id: string
  name: string
}

export interface TagsResult {
  tags: TagSummary[]
}

/** 浏览器提交的保存内容；密码按原始字符串传输，不做任何规范化。 */
export interface SaveCredentialPayload {
  name: string
  type: CredentialType
  username: string
  password: string
  url: string
  tagNames: string[]
}

/** 保存结果：新建凭据，或并入既有凭据的新账号项。 */
export type SaveCredentialOutcome = 'created' | 'merged'

export interface SaveCredentialResult {
  outcome: SaveCredentialOutcome
  credentialId: string
}

/** 主进程转发给桌面端界面的保存请求。 */
export interface BrowserSaveRequest {
  correlationId: string
  payload: SaveCredentialPayload
}

/** 界面回执；`result` 与 `errorCode` 互斥。 */
export interface BrowserSaveReply {
  correlationId: string
  result?: SaveCredentialResult
  errorCode?: ErrorCode
}

/** 主实例在 userData 下发布的连接信息。 */
export interface BridgeInfo {
  pipeName: string
  protocolVersion: number
  pid: number
}
