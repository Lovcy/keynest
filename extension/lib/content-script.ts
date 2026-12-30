/**
 * content script 的消息处理。
 *
 * 不直接引用 chrome.*，作用域通过参数注入，便于单测。
 */
import { applyFill, findFillTargets, readLoginFields } from './fill-fields'
import type { FillValues } from './fill-fields'
import {
  createPromptController,
  flattenCandidates,
  type PromptCandidate,
  type PromptController,
  type PromptHandlers
} from './inline-prompt'
import { INLINE_FILL_MESSAGE, INLINE_MATCHES_MESSAGE } from './bridge-router'
import type { InlineRequest } from './bridge-router'
import type { Result } from '@shared/types/common'
import type { FillDataResult, MatchesResult } from '@shared/types/bridge'

export const FILL_MESSAGE_TYPE = 'KEYNEST_FILL'
export const READ_LOGIN_FIELDS_MESSAGE_TYPE = 'KEYNEST_READ_LOGIN_FIELDS'
export const CONTENT_SCRIPT_LOADED_FLAG = 'keynestContentScriptLoaded'

export type FillFailureReason = 'NO_PASSWORD_FIELD' | 'FILL_FAILED'

export interface FillReply {
  ok: boolean
  reason?: FillFailureReason
}

/** 登录字段捕获结果；失败时不返回任何字段值。 */
export interface LoginFieldsReply {
  ok: boolean
  username?: string
  password?: string
}

export type ContentMessageListener = (
  message: unknown,
  sender: unknown,
  sendResponse: (reply: FillReply | LoginFieldsReply) => void
) => void

export interface ContentScriptScope {
  chrome: {
    runtime: {
      onMessage: { addListener: (listener: ContentMessageListener) => void }
    }
  }
  [key: string]: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function isFillMessage(message: unknown): boolean {
  return isRecord(message) && message['type'] === FILL_MESSAGE_TYPE
}

export function isReadLoginFieldsMessage(message: unknown): boolean {
  return isRecord(message) && message['type'] === READ_LOGIN_FIELDS_MESSAGE_TYPE
}

/** 只读捕获当前页面登录字段；不修改页面。 */
export function handleReadLoginFieldsMessage(message: unknown): LoginFieldsReply {
  if (!isReadLoginFieldsMessage(message)) return { ok: false }

  const fields = readLoginFields(document)
  if (fields === null) return { ok: false }
  return { ok: true, username: fields.username, password: fields.password }
}

export function handleFillMessage(message: unknown): FillReply {
  if (!isRecord(message) || message['type'] !== FILL_MESSAGE_TYPE) {
    return { ok: false, reason: 'FILL_FAILED' }
  }

  const password = message['password']
  if (typeof password !== 'string') return { ok: false, reason: 'FILL_FAILED' }

  const username = message['username']
  const values: FillValues = typeof username === 'string' ? { username, password } : { password }

  return applyFill(document, values) ? { ok: true } : { ok: false, reason: 'NO_PASSWORD_FIELD' }
}

/**
 * 注册填充消息监听。重复注入时直接返回，避免重复注册。
 */
export function registerContentScript(scope?: ContentScriptScope): ContentScriptScope {
  const target: ContentScriptScope = scope ?? (globalThis as unknown as ContentScriptScope)

  if (target[CONTENT_SCRIPT_LOADED_FLAG] === true) return target
  target[CONTENT_SCRIPT_LOADED_FLAG] = true

  target.chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (isFillMessage(message)) {
      sendResponse(handleFillMessage(message))
      return
    }
    if (isReadLoginFieldsMessage(message)) {
      sendResponse(handleReadLoginFieldsMessage(message))
    }
  })

  return target
}

// ---------------------------------------------------------------------------
// 页面内候选浮层（智能填充）
// ---------------------------------------------------------------------------

export const INLINE_FILL_FAILED_NOTICE = '填充失败，请重试'
export const INLINE_MISSING_NOTICE = '该凭据已不存在，请重新打开面板'

/** 会写入的输入框类型；先用它过滤，避免每次点击都全量扫描页面字段。 */
const TRIGGER_FIELD_TYPES: ReadonlySet<string> = new Set(['password', 'text', 'email', 'tel'])

/**
 * 只有「会被写入的那个账号框或密码框」才触发候选列表。
 * 用 `findFillTargets` 而不是自己猜字段，保证弹出来的地方就是能填的地方。
 */
function isTriggerField(doc: Document, value: EventTarget | null): value is HTMLInputElement {
  if (!(value instanceof HTMLInputElement)) return false
  if (!TRIGGER_FIELD_TYPES.has(value.type.toLowerCase())) return false
  const targets = findFillTargets(doc)
  if (targets === null) return false
  return value === targets.password || value === targets.username
}

function originOf(doc: Document): string | null {
  const origin = doc.defaultView?.location.origin
  return origin && origin !== 'null' ? origin : null
}

export interface InlineTriggerOptions {
  doc: Document
  /** 把消息交给 background；测试里注入假实现。 */
  sendMessage: (message: InlineRequest) => Promise<Result<unknown>>
  /** 便于测试注入假控制器；缺省使用 shadow DOM 实现。 */
  createController?: (doc: Document, handlers: PromptHandlers) => PromptController
}

/**
 * 页面内候选列表的开关标记：同一页面只挂一次，popup 注入与常驻脚本可能先后执行。
 */
export const INLINE_TRIGGER_FLAG = 'keynestInlineTriggerAttached'

/**
 * 监听账号框与密码框的聚焦/点击：当前站点存在匹配凭据时直接在字段下方展示候选列表，
 * 密码只在用户点击某条候选后才请求。返回清理函数。
 */
export function attachInlineFillTrigger(options: InlineTriggerOptions): () => void {
  const { doc, sendMessage } = options
  // 同一页面只挂一次；popup 注入与常驻脚本可能先后执行。
  const scope = doc.defaultView as unknown as Record<string, unknown> | null
  if (scope && scope[INLINE_TRIGGER_FLAG] === true) return () => undefined
  if (scope) scope[INLINE_TRIGGER_FLAG] = true

  const holder: { controller: PromptController | null } = { controller: null }
  let current: HTMLInputElement | null = null
  let pending: HTMLInputElement | null = null

  const notice = (message: string): void => {
    holder.controller?.showNotice(message)
  }

  const requestFill = async (candidate: PromptCandidate): Promise<void> => {
    const origin = originOf(doc)
    const input = current
    if (!origin || !input) return

    holder.controller?.showBusy()
    const payload: InlineRequest =
      candidate.itemId === undefined
        ? { type: INLINE_FILL_MESSAGE, origin, credentialId: candidate.credentialId }
        : {
            type: INLINE_FILL_MESSAGE,
            origin,
            credentialId: candidate.credentialId,
            itemId: candidate.itemId
          }

    try {
      const result = await sendMessage(payload)
      if (!result.ok) {
        // 失败后允许用户再点一次同一字段重试。
        current = null
        notice(
          result.error.code === 'E_NOT_FOUND' ? INLINE_MISSING_NOTICE : INLINE_FILL_FAILED_NOTICE
        )
        return
      }
      const data = result.data as FillDataResult
      if (!applyFill(doc, { username: data.username, password: data.password })) {
        current = null
        notice(INLINE_FILL_FAILED_NOTICE)
        return
      }
      current = null
      holder.controller?.hide()
    } catch {
      current = null
      notice(INLINE_FILL_FAILED_NOTICE)
    }
  }

  const handlers: PromptHandlers = {
    onPick(candidate) {
      void requestFill(candidate)
    },
    onDismiss() {
      current = null
      holder.controller?.hide()
    }
  }

  const controller =
    options.createController?.(doc, handlers) ?? createPromptController({ doc, handlers })
  holder.controller = controller

  const requestMatches = async (input: HTMLInputElement): Promise<void> => {
    const origin = originOf(doc)
    if (!origin) return

    pending = input
    try {
      const result = await sendMessage({ type: INLINE_MATCHES_MESSAGE, origin })
      // 桌面端未运行、已锁定、无匹配时一律不显示：有匹配才弹出。
      if (!result.ok) return
      const matches = (result.data as MatchesResult).matches ?? []
      const rows = flattenCandidates(matches)
      if (rows.length === 0) return
      if (current !== input) return
      controller.anchorTo(input)
      controller.showList(rows)
    } catch {
      // 宿主未运行等连接异常：静默保持隐藏。
    } finally {
      if (pending === input) pending = null
    }
  }

  /** 账号框与密码框都触发；列表已展开或查询在途时不重复请求，收起后可再次唤出。 */
  const onActivate = (event: Event): void => {
    const target = event.target
    if (!isTriggerField(doc, target)) return
    if (target === current && (controller.state.kind !== 'hidden' || pending === target)) return
    current = target
    controller.hide()
    controller.anchorTo(target)
    void requestMatches(target)
  }

  doc.addEventListener('focusin', onActivate, true)
  doc.addEventListener('pointerdown', onActivate, true)

  return () => {
    doc.removeEventListener('focusin', onActivate, true)
    doc.removeEventListener('pointerdown', onActivate, true)
    controller.dispose()
    if (scope) scope[INLINE_TRIGGER_FLAG] = false
  }
}
