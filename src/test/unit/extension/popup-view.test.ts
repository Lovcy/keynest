// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ERROR_MESSAGES } from '@shared/error-codes'
import type { BridgeMatch } from '@shared/types/bridge'
import { PopupView } from '../../../../extension/lib/popup-view'

function match(overrides: Partial<BridgeMatch> = {}): BridgeMatch {
  return {
    credentialId: 'c1',
    name: '示例站点',
    type: 'website',
    username: 'alice',
    itemCount: 2,
    items: [{ itemId: 'i1', name: '账号项 1', username: 'alice' }],
    ...overrides
  }
}

function setup(): { root: HTMLElement; view: PopupView } {
  const root = document.createElement('div')
  document.body.appendChild(root)
  return { root, view: new PopupView(root) }
}

function click(root: HTMLElement, testId: string): void {
  const node = root.querySelector(`[data-testid="${testId}"]`)
  if (node === null) throw new Error(`找不到 ${testId}`)
  ;(node as HTMLElement).click()
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('PopupView', () => {
  it('列表只渲染名称、类型、用户名与账号项数量', () => {
    const { root, view } = setup()

    view.showMatches([match()])

    const item = root.querySelector('[data-testid="match-item"]')
    expect(item?.querySelectorAll('span')).toHaveLength(4)
    expect(root.querySelector('[data-testid="match-name"]')?.textContent).toBe('示例站点')
    expect(root.querySelector('[data-testid="match-type"]')?.textContent).toBe('网站')
    expect(root.querySelector('[data-testid="match-username"]')?.textContent).toBe('alice')
    expect(root.querySelector('[data-testid="match-count"]')?.textContent).toBe('2 个账号项')
  })

  it('列表中不出现密码输入框或秘密字段', () => {
    const { root, view } = setup()

    view.showMatches([match()])

    expect(root.querySelector('input')).toBeNull()
    expect(root.innerHTML).not.toContain('password')
    expect(root.innerHTML).not.toContain('备注')
  })

  it('没有匹配时显示空状态', () => {
    const { root, view } = setup()

    view.showMatches([])

    expect(root.querySelector('[data-testid="empty"]')?.textContent).toBe('当前站点没有匹配的凭据')
    expect(root.querySelector('[data-testid="match-list"]')).toBeNull()
  })

  it.each([['E_LOCKED'], ['E_APP_NOT_RUNNING'], ['E_TIMEOUT'], ['E_PROTOCOL_VERSION']] as const)(
    '错误状态显示 %s 的固定文案',
    (code) => {
      const { root, view } = setup()

      view.showError(code)

      const node = root.querySelector('[data-testid="error"]')
      expect(node?.textContent).toBe(ERROR_MESSAGES[code])
      expect(node?.getAttribute('data-code')).toBe(code)
    }
  )

  it('点击凭据只进入确认，确认后才触发填充', () => {
    const { root, view } = setup()
    const onConfirmFill = vi.fn()
    view.onSelectMatch = (selected) => view.showConfirm(selected)
    view.onConfirmFill = onConfirmFill

    view.showMatches([match()])
    click(root, 'match-button')

    expect(onConfirmFill).not.toHaveBeenCalled()
    expect(root.querySelector('[data-testid="confirm"]')).not.toBeNull()
    expect(view.selectedMatch?.credentialId).toBe('c1')

    click(root, 'confirm-button')
    expect(onConfirmFill).toHaveBeenCalledTimes(1)
  })

  it('取消后回到匹配列表并清空选中项', () => {
    const { root, view } = setup()
    const matches = [match()]
    view.onSelectMatch = (selected) => view.showConfirm(selected)
    view.onCancelFill = () => view.showMatches(matches)

    view.showMatches(matches)
    click(root, 'match-button')
    click(root, 'cancel-button')

    expect(view.selectedMatch).toBeNull()
    expect(root.querySelector('[data-testid="match-list"]')).not.toBeNull()
  })

  it('非 http 页面显示固定提示', () => {
    const { root, view } = setup()

    view.showUnsupportedPage()

    expect(root.querySelector('[data-testid="unsupported"]')?.textContent).toContain('不支持填充')
  })

  it('填充结果显示成功或失败', () => {
    const { root, view } = setup()

    view.showResult(true, '已填充到当前页面')
    expect(root.querySelector('[data-testid="result-success"]')?.textContent).toBe(
      '已填充到当前页面'
    )

    view.showResult(false, '当前页面找不到密码输入框')
    expect(root.querySelector('[data-testid="result-failure"]')?.textContent).toBe(
      '当前页面找不到密码输入框'
    )
  })
})

describe('保存表单', () => {
  it('匹配列表提供保存入口', () => {
    const { root, view } = setup()

    view.showMatches([match()])

    expect(root.querySelector('[data-testid="open-save-form"]')).not.toBeNull()
  })

  it('空状态也提供保存入口', () => {
    const { root, view } = setup()

    view.showEmpty()

    expect(root.querySelector('[data-testid="empty"]')).not.toBeNull()
    expect(root.querySelector('[data-testid="open-save-form"]')).not.toBeNull()
  })

  it('点击入口触发回调', () => {
    const { root, view } = setup()
    const onOpenSaveForm = vi.fn()
    view.onOpenSaveForm = onOpenSaveForm

    view.showEmpty()
    click(root, 'open-save-form')

    expect(onOpenSaveForm).toHaveBeenCalledTimes(1)
  })

  it('表单渲染全部字段且密码框默认遮挡', () => {
    const { root, view } = setup()

    view.showSaveForm(
      {
        name: '示例站点',
        type: 'website',
        username: 'alice',
        password: 's3cret',
        url: 'https://example.com',
        tagNames: []
      },
      ['工作', '生活']
    )

    expect(root.querySelector('[data-testid="save-name"]')).not.toBeNull()
    expect(root.querySelector('[data-testid="save-username"]')).not.toBeNull()
    expect(root.querySelector('[data-testid="save-url"]')).not.toBeNull()

    const password = root.querySelector('[data-testid="save-password"]') as HTMLInputElement
    expect(password.type).toBe('password')
    expect(password.value).toBe('s3cret')

    const type = root.querySelector('[data-testid="save-type"]') as HTMLSelectElement
    expect(type.value).toBe('website')
    expect(type.querySelectorAll('option')).toHaveLength(6)

    const tags = root.querySelector('[data-testid="save-tags"]') as HTMLInputElement
    expect(tags.getAttribute('list')).toBe('save-tag-options')
    expect(root.querySelectorAll('#save-tag-options option')).toHaveLength(2)
  })

  it('提交时回传表单值并拆分标签', () => {
    const { root, view } = setup()
    const onSubmitSave = vi.fn()
    view.onSubmitSave = onSubmitSave

    view.showSaveForm(
      {
        name: '',
        type: 'website',
        username: '',
        password: '',
        url: 'https://example.com',
        tagNames: []
      },
      []
    )

    ;(root.querySelector('[data-testid="save-name"]') as HTMLInputElement).value = '新站点'
    ;(root.querySelector('[data-testid="save-username"]') as HTMLInputElement).value = 'bob'
    ;(root.querySelector('[data-testid="save-password"]') as HTMLInputElement).value = '001234'
    ;(root.querySelector('[data-testid="save-tags"]') as HTMLInputElement).value =
      '工作, 生活，临时'

    const form = root.querySelector('form')
    if (form === null) throw new Error('找不到保存表单')
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))

    expect(onSubmitSave).toHaveBeenCalledTimes(1)
    expect(view.saveFormValues).toEqual({
      name: '新站点',
      type: 'website',
      username: 'bob',
      password: '001234',
      url: 'https://example.com',
      tagNames: ['工作', '生活', '临时']
    })
  })

  it('取消保存触发回调', () => {
    const { root, view } = setup()
    const onCancelSave = vi.fn()
    view.onCancelSave = onCancelSave

    view.showSaveForm(
      { name: '', type: 'website', username: '', password: '', url: '', tagNames: [] },
      []
    )
    click(root, 'save-cancel')

    expect(onCancelSave).toHaveBeenCalledTimes(1)
  })
})

describe('保存表单校验提示', () => {
  const FORM = {
    name: '',
    type: 'website' as const,
    username: '',
    password: '',
    url: 'https://example.com',
    tagNames: []
  }

  it('每个字段都预留空的提示元素', () => {
    const { root, view } = setup()

    view.showSaveForm(FORM, [])

    for (const field of ['name', 'username', 'password', 'url', 'tags']) {
      const node = root.querySelector(`[data-testid="save-error-${field}"]`)
      expect(node?.textContent).toBe('')
      expect(node?.getAttribute('role')).toBe('alert')
    }
  })

  it('显示字段提示、标记 aria-invalid 并保留已输入的值', () => {
    const { root, view } = setup()

    view.showSaveForm({ ...FORM, name: '站点', username: 'alice', password: 's3cret' }, [])
    view.showSaveErrors({ name: '请填写名称', url: '网站链接格式不正确' })

    expect(root.querySelector('[data-testid="save-error-name"]')?.textContent).toBe('请填写名称')
    expect(root.querySelector('[data-testid="save-error-url"]')?.textContent).toBe(
      '网站链接格式不正确'
    )
    expect(root.querySelector('[data-testid="save-error-username"]')?.textContent).toBe('')
    expect(root.querySelector('[data-testid="save-name"]')?.getAttribute('aria-invalid')).toBe(
      'true'
    )
    expect(root.querySelector('[data-testid="save-username"]')?.getAttribute('aria-invalid')).toBe(
      null
    )
    expect((root.querySelector('[data-testid="save-name"]') as HTMLInputElement).value).toBe('站点')
    expect((root.querySelector('[data-testid="save-password"]') as HTMLInputElement).value).toBe(
      's3cret'
    )
  })

  it('传入空错误对象时清除旧提示', () => {
    const { root, view } = setup()

    view.showSaveForm(FORM, [])
    view.showSaveErrors({ name: '请填写名称', username: '请填写用户名' })
    view.showSaveErrors({})

    expect(root.querySelector('[data-testid="save-error-name"]')?.textContent).toBe('')
    expect(root.querySelector('[data-testid="save-error-username"]')?.textContent).toBe('')
    expect(root.querySelector('[data-testid="save-name"]')?.getAttribute('aria-invalid')).toBeNull()
    expect(
      root.querySelector('[data-testid="save-username"]')?.getAttribute('aria-invalid')
    ).toBeNull()
  })
})

describe('表单生命周期', () => {
  it('离开表单视图后密码不再留在 DOM 中', () => {
    const { root, view } = setup()

    view.showSaveForm(
      {
        name: '站点',
        type: 'website',
        username: 'alice',
        password: 's3cret',
        url: '',
        tagNames: []
      },
      []
    )
    expect((root.querySelector('[data-testid="save-password"]') as HTMLInputElement).value).toBe(
      's3cret'
    )

    view.showResult(true, '已保存到钥匣')

    expect(root.innerHTML).not.toContain('s3cret')
    expect(view.saveFormValues).toBeNull()
  })

  it('重置后表单值与选中项都清空', () => {
    const { root, view } = setup()

    view.showMatches([match()])
    view.showSaveForm(
      {
        name: '站点',
        type: 'website',
        username: 'alice',
        password: 's3cret',
        url: '',
        tagNames: []
      },
      []
    )

    const form = root.querySelector('form')
    if (form === null) throw new Error('找不到保存表单')
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    expect(view.saveFormValues?.password).toBe('s3cret')

    view.reset()

    expect(view.saveFormValues).toBeNull()
    expect(view.selectedMatch).toBeNull()
  })
})
