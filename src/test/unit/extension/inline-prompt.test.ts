// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MatchesResult } from '@shared/types/bridge'
import {
  INLINE_PROMPT_HOST_ID,
  createPromptController,
  flattenCandidates,
  renderPromptContent,
  type PromptCandidate,
  type PromptHandlers
} from '../../../../extension/lib/inline-prompt'

const CANDIDATE: PromptCandidate = {
  credentialId: 'c1',
  credentialName: '示例站点',
  itemId: 'i1',
  itemName: '主号',
  username: 'alice'
}

function createHandlers(): PromptHandlers {
  return {
    onExpand: vi.fn(() => undefined),
    onPick: vi.fn<(candidate: PromptCandidate) => void>(),
    onDismiss: vi.fn(() => undefined)
  }
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('flattenCandidates', () => {
  it('每个账号项展开成一行', () => {
    const rows = flattenCandidates([
      {
        credentialId: 'c1',
        name: '示例站点',
        itemCount: 2,
        items: [
          { itemId: 'i1', name: '主号', username: 'alice' },
          { itemId: 'i2', name: '备用', username: 'alice+1' }
        ]
      }
    ])

    expect(rows).toHaveLength(2)
    expect(rows[0]).toEqual({
      credentialId: 'c1',
      credentialName: '示例站点',
      itemId: 'i1',
      itemName: '主号',
      username: 'alice'
    })
    expect(rows[1]?.itemId).toBe('i2')
  })

  it('没有账号项时仍保留凭据一行', () => {
    const rows = flattenCandidates([
      { credentialId: 'c1', name: '示例站点', itemCount: 0, items: [] }
    ])
    expect(rows).toHaveLength(1)
    expect(rows[0]?.credentialName).toBe('示例站点')
  })
})

describe('renderPromptContent', () => {
  it('隐藏状态不渲染任何内容', () => {
    expect(renderPromptContent({ kind: 'hidden' }, createHandlers())).toBeNull()
  })

  it('入口显示匹配数量', () => {
    const node = renderPromptContent({ kind: 'entry', count: 3 }, createHandlers())
    expect(node?.textContent).toBe('钥匣 · 3')
  })

  it('点击入口触发展开回调', () => {
    const handlers = createHandlers()
    const node = renderPromptContent({ kind: 'entry', count: 1 }, handlers) as HTMLElement

    node.dispatchEvent(new Event('click', { bubbles: true }))
    expect(handlers.onExpand).toHaveBeenCalledTimes(1)
  })

  it('候选行显示凭据名与用户名，不含密码', () => {
    const node = renderPromptContent(
      { kind: 'list', candidates: [CANDIDATE] },
      createHandlers()
    ) as HTMLElement

    expect(node.textContent).toContain('示例站点 · 主号')
    expect(node.textContent).toContain('alice')
    expect(node.querySelector('input')).toBeNull()
    expect(JSON.stringify(node.textContent)).not.toContain('password')
  })

  it('点击候选行触发选择回调', () => {
    const handlers = createHandlers()
    const node = renderPromptContent(
      { kind: 'list', candidates: [CANDIDATE] },
      handlers
    ) as HTMLElement

    const row = node.querySelector('button') as HTMLElement
    row.dispatchEvent(new Event('click', { bubbles: true }))
    expect(handlers.onPick).toHaveBeenCalledWith(CANDIDATE)
  })

  it('提示状态显示文案', () => {
    const node = renderPromptContent({ kind: 'notice', message: '请先解锁' }, createHandlers())
    expect(node?.textContent).toBe('请先解锁')
  })
})

describe('createPromptController', () => {
  it('初始为隐藏，显示入口后挂载到页面', () => {
    const controller = createPromptController({ doc: document, handlers: createHandlers() })
    expect(controller.state.kind).toBe('hidden')

    controller.showEntry(2)

    expect(controller.state).toEqual({ kind: 'entry', count: 2 })
    expect(document.getElementById(INLINE_PROMPT_HOST_ID)).not.toBeNull()
  })

  it('重复 showEntry 不产生第二个浮层', () => {
    const controller = createPromptController({ doc: document, handlers: createHandlers() })

    controller.showEntry(1)
    controller.showEntry(4)

    expect(document.querySelectorAll(`#${INLINE_PROMPT_HOST_ID}`)).toHaveLength(1)
    expect(controller.state).toEqual({ kind: 'entry', count: 4 })
  })

  it('hide 移除浮层节点', () => {
    const controller = createPromptController({ doc: document, handlers: createHandlers() })

    controller.showList([CANDIDATE])
    controller.hide()

    expect(controller.state.kind).toBe('hidden')
    expect(document.getElementById(INLINE_PROMPT_HOST_ID)).toBeNull()
  })

  it('浮层使用 shadow root 隔离样式，且内部不含密码', () => {
    const controller = createPromptController({ doc: document, handlers: createHandlers() })
    controller.showList([CANDIDATE])

    const host = document.getElementById(INLINE_PROMPT_HOST_ID) as HTMLElement
    expect(host.shadowRoot).not.toBeNull()
    // 内部只有展示内容，没有密码输入框。
    expect(host.shadowRoot?.querySelector('input[type="password"]')).toBeNull()
    expect(host.shadowRoot?.textContent).not.toContain('password')
  })

  it('dispose 清理浮层并回到隐藏', () => {
    const controller = createPromptController({ doc: document, handlers: createHandlers() })
    controller.showEntry(1)
    controller.dispose()

    expect(controller.state.kind).toBe('hidden')
    expect(document.getElementById(INLINE_PROMPT_HOST_ID)).toBeNull()
  })

  it('匹配结果为空时不显示入口', () => {
    const matches: MatchesResult = { matches: [] }
    const rows = flattenCandidates(matches.matches)
    expect(rows).toHaveLength(0)
  })
})
