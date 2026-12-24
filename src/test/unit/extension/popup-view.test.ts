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
