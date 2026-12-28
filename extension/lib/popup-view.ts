/**
 * popup 视图。只负责渲染与事件回调，不直接访问桥接或浏览器 API。
 */
import type { ErrorCode } from '@shared/error-codes'
import { ERROR_MESSAGES } from '@shared/error-codes'
import type { BridgeMatch } from '@shared/types/bridge'
import type { CredentialType } from '@shared/types/vault'
import { SAVE_FIELDS } from './save-validation'
import type { SaveField, SaveFormErrors } from './save-validation'

const TYPE_LABELS: Record<CredentialType, string> = {
  website: '网站',
  email: '邮箱',
  game: '游戏',
  software: '软件',
  'bank-card': '银行卡',
  other: '其他'
}

const TYPE_OPTIONS: readonly CredentialType[] = [
  'website',
  'email',
  'game',
  'software',
  'bank-card',
  'other'
]

/** 保存表单的初始值。 */
export interface SaveFormValues {
  name: string
  type: CredentialType
  username: string
  password: string
  url: string
  tagNames: string[]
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

/** 把逗号/顿号分隔的标签文本拆成名称列表，丢弃空项。 */
export function splitTagNames(value: string): string[] {
  return value
    .split(/[,，、]/)
    .map((name) => name.trim())
    .filter((name) => name !== '')
}

export class PopupView {
  private readonly root: HTMLElement
  private selected: BridgeMatch | null = null
  private form: SaveFormValues | null = null
  private saveErrorNodes: Partial<Record<SaveField, HTMLElement>> = {}
  private saveInputs: Partial<Record<SaveField, HTMLElement>> = {}

  onSelectMatch: (match: BridgeMatch) => void = () => undefined
  onConfirmFill: () => void = () => undefined
  onCancelFill: () => void = () => undefined
  onOpenSaveForm: () => void = () => undefined
  onSubmitSave: () => void = () => undefined
  onCancelSave: () => void = () => undefined

  constructor(root: HTMLElement) {
    this.root = root
  }

  get selectedMatch(): BridgeMatch | null {
    return this.selected
  }

  /** 当前保存表单的值；不在表单视图时为 null。 */
  get saveFormValues(): SaveFormValues | null {
    return this.form
  }

  reset(): void {
    this.selected = null
    this.form = null
    this.saveErrorNodes = {}
    this.saveInputs = {}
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
    this.appendSaveEntry()
  }

  /** 「保存到钥匣」入口；匹配列表与空状态都提供。 */
  private appendSaveEntry(): void {
    const button = element(
      'button',
      { type: 'button', 'data-testid': 'open-save-form' },
      '保存到钥匣'
    )
    button.addEventListener('click', () => {
      this.onOpenSaveForm()
    })
    this.root.append(button)
  }

  /** 渲染保存表单；`tagOptions` 为既有标签名称，用于输入建议。 */
  showSaveForm(initial: SaveFormValues, tagOptions: readonly string[]): void {
    this.reset()

    const form = element('form', { 'data-testid': 'save-form' })

    const nameInput = this.appendField(form, 'save-name', '名称', 'text', initial.name)
    this.saveInputs.name = nameInput
    this.appendError(form, 'name')
    const typeSelect = element('select', { 'data-testid': 'save-type' })
    for (const type of TYPE_OPTIONS) {
      const option = element('option', { value: type }, TYPE_LABELS[type])
      if (type === initial.type) option.setAttribute('selected', 'selected')
      typeSelect.append(option)
    }
    this.appendLabeled(form, '类型', typeSelect)

    const usernameInput = this.appendField(
      form,
      'save-username',
      '用户名',
      'text',
      initial.username
    )
    this.saveInputs.username = usernameInput
    this.appendError(form, 'username')
    const passwordInput = this.appendField(
      form,
      'save-password',
      '密码',
      'password',
      initial.password
    )
    this.saveInputs.password = passwordInput
    this.appendError(form, 'password')
    const urlInput = this.appendField(form, 'save-url', '网站链接', 'text', initial.url)
    this.saveInputs.url = urlInput
    this.appendError(form, 'url')

    const tagInput = this.appendField(
      form,
      'save-tags',
      '标签（用逗号分隔）',
      'text',
      initial.tagNames.join(', ')
    )
    this.saveInputs.tags = tagInput
    this.appendError(form, 'tags')
    if (tagOptions.length > 0) {
      const datalist = element('datalist', { id: 'save-tag-options' })
      for (const name of tagOptions) {
        datalist.append(element('option', { value: name }))
      }
      tagInput.setAttribute('list', 'save-tag-options')
      form.append(datalist)
    }

    const submit = element('button', { type: 'submit', 'data-testid': 'save-submit' }, '保存到钥匣')
    const cancel = element(
      'button',
      {
        type: 'button',
        'data-testid': 'save-cancel'
      },
      '取消'
    )
    cancel.addEventListener('click', () => {
      this.onCancelSave()
    })

    form.addEventListener('submit', (event) => {
      event.preventDefault()
      this.form = {
        name: nameInput.value,
        type: typeSelect.value as CredentialType,
        username: usernameInput.value,
        password: passwordInput.value,
        url: urlInput.value,
        tagNames: splitTagNames(tagInput.value)
      }
      this.onSubmitSave()
    })

    form.append(submit, cancel)
    this.root.append(form)
  }

  /** 显示或清除字段级提示；不改动用户已输入的内容。 */
  showSaveErrors(errors: SaveFormErrors): void {
    for (const field of SAVE_FIELDS) {
      const message = errors[field]
      const node = this.saveErrorNodes[field]
      if (node !== undefined) node.textContent = message ?? ''
      const input = this.saveInputs[field]
      if (input !== undefined) {
        if (message !== undefined) input.setAttribute('aria-invalid', 'true')
        else input.removeAttribute('aria-invalid')
      }
    }
  }

  private appendError(form: HTMLElement, field: SaveField): void {
    const node = element('span', {
      'data-testid': `save-error-${field}`,
      class: 'save-field-error',
      role: 'alert'
    })
    this.saveErrorNodes[field] = node
    form.append(node)
  }

  private appendField(
    form: HTMLElement,
    testId: string,
    label: string,
    type: string,
    value: string
  ): HTMLInputElement {
    const input = element('input', { type, 'data-testid': testId })
    input.value = value
    this.appendLabeled(form, label, input)
    return input
  }

  private appendLabeled(form: HTMLElement, label: string, control: HTMLElement): void {
    const wrapper = element('label', { 'data-testid': 'save-field' })
    wrapper.append(element('span', {}, label), control)
    form.append(wrapper)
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
    this.appendSaveEntry()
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
