/**
 * popup 控制器：把视图、桥接客户端与页面注入串起来。
 *
 * 只有用户在确认区点击「填充」后才请求 GET_FILL_DATA。
 */
import type { BridgeMatch, FillDataResult, MatchesResult } from '@shared/types/bridge'
import type { BridgeClient } from './bridge-client'
import { PopupView } from './popup-view'

export interface PopupTarget {
  tabId: number
  origin: string
}

export type FillOutcome = { ok: true } | { ok: false; reason: 'NO_PASSWORD_FIELD' | 'FILL_FAILED' }

export interface PopupControllerDeps {
  root: HTMLElement
  client: BridgeClient
  resolveTarget: () => Promise<PopupTarget | null>
  injectAndFill: (target: PopupTarget, values: FillDataResult) => Promise<FillOutcome>
}

interface PopupState {
  target: PopupTarget | null
  matches: BridgeMatch[]
}

async function loadMatches(
  view: PopupView,
  deps: PopupControllerDeps,
  state: PopupState
): Promise<void> {
  view.showLoading()

  const target = await deps.resolveTarget()
  state.target = target
  if (target === null) {
    view.showUnsupportedPage()
    return
  }

  const result = await deps.client.request<MatchesResult>('GET_MATCHES', { origin: target.origin })
  if (!result.ok) {
    view.showError(result.error.code)
    return
  }

  state.matches = result.data.matches
  view.showMatches(state.matches)
}

async function confirmFill(
  view: PopupView,
  deps: PopupControllerDeps,
  state: PopupState
): Promise<void> {
  const selected = view.selectedMatch
  const target = state.target
  if (selected === null || target === null) return

  view.showLoading('正在填充…')

  const result = await deps.client.request<FillDataResult>('GET_FILL_DATA', {
    credentialId: selected.credentialId
  })
  if (!result.ok) {
    view.showError(result.error.code)
    return
  }

  const outcome = await deps.injectAndFill(target, result.data)
  if (outcome.ok) {
    view.showResult(true, '已填充到当前页面')
    return
  }
  view.showResult(
    false,
    outcome.reason === 'NO_PASSWORD_FIELD' ? '当前页面找不到密码输入框' : '填充失败，请重试'
  )
}

export function startPopup(deps: PopupControllerDeps): PopupView {
  const state: PopupState = { target: null, matches: [] }
  const view = new PopupView(deps.root)

  view.onSelectMatch = (match) => {
    view.showConfirm(match)
  }
  view.onConfirmFill = () => {
    void confirmFill(view, deps, state)
  }
  view.onCancelFill = () => {
    view.showMatches(state.matches)
  }

  void loadMatches(view, deps, state)
  return view
}
