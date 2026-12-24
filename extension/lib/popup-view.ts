/**
 * popup 视图。只负责渲染与事件回调，不直接访问桥接或浏览器 API。
 */
import type { ErrorCode } from '@shared/error-codes'
import { ERROR_MESSAGES } from '@shared/error-codes'
import type { BridgeMatch } from '@shared/types/bridge'
import type { CredentialType } from '@shared/types/vault'

const TYPE_LABELS: Record<CredentialType, string> = {
  website: '网站',
  email: '邮箱',
  game: '游戏',
  software: '软件',
  'bank-card': '银行卡',
  other: '其他'
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Record<string, string>,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  for (const [name, value] of Object.entries(attributes)) {
    node.setAttribute(name, value)
  }
  if (text !== undefined) node.textContent = text
  return node
}

export class PopupView {
  private readonly root: HTMLElement
  private selected: BridgeMatch | null = null

  onSelectMatch: (match: BridgeMatch) => void = () => undefined
  onConfirmFill: () => void = () => undefined
  onCancelFill: () => void = () => undefined

  constructor(root: HTMLElement) {
    this.root = root
  }

  get selectedMatch(): BridgeMatch | null {
    return this.selected
  }

  reset(): void {
    this.selected = null
    this.root.replaceChildren()
  }

  showLoading(message = '正在查询凭据…'): void {
    this.reset()
    this.root.append(element('p', { 'data-testid': 'loading', role: 'status' }, message))
  }

  showError(code: ErrorCode): void {
    this.reset()
    const message = ERROR_MESSAGES[code] ?? ERROR_MESSAGES.E_INTERNAL
    this.root.append(
      element('p', { 'data-testid': 'error', 'data-code': code, role: 'alert' }, message)
    )
  }

  showEmpty(): void {
    this.reset()
    this.root.append(element('p', { 'data-testid': 'empty' }, '当前站点没有匹配的凭据'))
  }

  showUnsupportedPage(): void {
    this.reset()
    this.root.append(
      element(
        'p',
        { 'data-testid': 'unsupported' },
        '当前页面不支持填充，请在 http 或 https 页面使用'
      )
    )
  }

  showMatches(matches: readonly BridgeMatch[]): void {
    this.reset()
    if (matches.length === 0) {
      this.showEmpty()
      return
    }

    const list = element('ul', { 'data-testid': 'match-list' })
    for (const match of matches) {
      const button = element('button', {
        type: 'button',
        'data-testid': 'match-button',
        'data-credential-id': match.credentialId
      })
      button.append(
        element('span', { 'data-testid': 'match-name' }, match.name),
        element('span', { 'data-testid': 'match-type' }, TYPE_LABELS[match.type] ?? '其他'),
        element('span', { 'data-testid': 'match-username' }, match.username),
        element(
          'span',
          { 'data-testid': 'match-count' },
          match.itemCount > 1 ? `${match.itemCount} 个账号项` : '1 个账号项'
        )
      )
      button.addEventListener('click', () => {
        this.onSelectMatch(match)
      })

      const item = element('li', { 'data-testid': 'match-item' })
      item.append(button)
      list.append(item)
    }

    this.root.append(list)
  }

  showConfirm(match: BridgeMatch): void {
    this.reset()
    this.selected = match

    const panel = element('div', { 'data-testid': 'confirm' })
    panel.append(
      element('p', {}, '确认填充到当前页面？'),
      element('p', { 'data-testid': 'confirm-name' }, match.name),
      element('p', { 'data-testid': 'confirm-username' }, match.username)
    )

    const confirm = element('button', { type: 'button', 'data-testid': 'confirm-button' }, '填充')
    confirm.addEventListener('click', () => {
      this.onConfirmFill()
    })

    const cancel = element('button', { type: 'button', 'data-testid': 'cancel-button' }, '取消')
    cancel.addEventListener('click', () => {
      this.selected = null
      this.onCancelFill()
    })

    panel.append(confirm, cancel)
    this.root.append(panel)
  }

  showResult(ok: boolean, message: string): void {
    this.reset()
    this.root.append(
      element(
        'p',
        { 'data-testid': ok ? 'result-success' : 'result-failure', role: 'status' },
        message
      )
    )
  }
}
