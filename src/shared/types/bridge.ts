import type { ErrorCode } from '../error-codes'
import type { CredentialType } from './vault'

/** 桥接只读消息类型；写操作留到后续阶段。 */
export type BridgeRequestType = 'PING' | 'GET_VAULT_STATUS' | 'GET_MATCHES' | 'GET_FILL_DATA'

export const BRIDGE_REQUEST_TYPES: readonly BridgeRequestType[] = [
  'PING',
  'GET_VAULT_STATUS',
  'GET_MATCHES',
  'GET_FILL_DATA'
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

/** 匹配到的凭据摘要；不含密码、PIN、卡号、备注与密码历史。 */
export interface BridgeMatch {
  credentialId: string
  name: string
  type: CredentialType
  username: string
  itemCount: number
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
}

/** 主实例在 userData 下发布的连接信息。 */
export interface BridgeInfo {
  pipeName: string
  protocolVersion: number
  pid: number
}
