/**
 * popup 控制器：把视图、桥接客户端与页面注入串起来。
 *
 * 只有用户在确认区点击「填充」后才请求 GET_FILL_DATA；
 * 只有用户提交保存表单后才请求 SAVE_CREDENTIAL。
 */
import type {
  BridgeMatch,
  FillDataResult,
  MatchesResult,
  SaveCredentialResult,
  TagsResult
} from '@shared/types/bridge'
import type { BridgeClient } from './bridge-client'
import type { LoginFields } from './fill-fields'
import { PopupView } from './popup-view'
import { validateSaveForm } from './save-validation'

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
  /** 读取当前页面登录字段用于预填；页面不支持时返回 null。 */
  captureLoginFields: (target: PopupTarget) => Promise<LoginFields | null>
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
    credentialId: selected.credentialId,
    origin: target.origin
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

/** 既有标签名称；查询失败时退化为空列表，保存仍可继续。 */
async function loadTagNames(client: BridgeClient): Promise<string[]> {
  const result = await client.request<TagsResult>('GET_TAGS', {})
  return result.ok ? result.data.tags.map((tag) => tag.name) : []
}

async function openSaveForm(
  view: PopupView,
  deps: PopupControllerDeps,
  state: PopupState
): Promise<void> {
  const target = state.target
  if (target === null) return

  view.showLoading('正在准备保存表单…')

  const [fields, tags] = await Promise.all([
    deps.captureLoginFields(target),
    loadTagNames(deps.client)
  ])

  view.showSaveForm(
    {
      name: '',
      type: 'website',
      username: fields?.username ?? '',
      password: fields?.password ?? '',
      url: target.origin,
      tagNames: []
    },
    tags
  )
}

async function submitSave(view: PopupView, deps: PopupControllerDeps): Promise<void> {
  const values = view.saveFormValues
  if (values === null) return

  const errors = validateSaveForm(values)
  if (Object.keys(errors).length > 0) {
    view.showSaveErrors(errors)
    return
  }

  view.showSaveErrors({})
  view.showLoading('正在保存…')

  const result = await deps.client.request<SaveCredentialResult>('SAVE_CREDENTIAL', {
    name: values.name,
    type: values.type,
    username: values.username,
    password: values.password,
    url: values.url,
    tagNames: values.tagNames
  })

  if (!result.ok) {
    view.showError(result.error.code)
    return
  }

  view.showResult(true, result.data.outcome === 'created' ? '已保存到钥匣' : '已合并到既有凭据')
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
  view.onOpenSaveForm = () => {
    void openSaveForm(view, deps, state)
  }
  view.onSubmitSave = () => {
    void submitSave(view, deps)
  }
  view.onCancelSave = () => {
    view.showMatches(state.matches)
  }

  void loadMatches(view, deps, state)
  return view
}
