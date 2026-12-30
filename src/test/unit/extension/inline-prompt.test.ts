// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MatchesResult } from '@shared/types/bridge'
import {
  BRAND_NAME,
  INLINE_PROMPT_HOST_ID,
  accountCountLabel,
  createPromptController,
  flattenCandidates,
  renderPromptContent,
  resolveAnchorRect,
  resolvePanelWidth,
  type FieldRect,
  type PanelSize,
  type PromptCandidate,
  type PromptHandlers,
  type ViewportSize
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
    onPick: vi.fn<(candidate: PromptCandidate) => void>(),
    onDismiss: vi.fn(() => undefined)
  }
}

function fieldRect(overrides: Partial<FieldRect> = {}): FieldRect {
  return { left: 100, right: 300, top: 400, bottom: 440, width: 200, ...overrides }
}

const VIEWPORT: ViewportSize = { width: 1024, height: 768 }

function stubRect(element: HTMLElement, overrides: Partial<FieldRect>): void {
  element.getBoundingClientRect = () =>
    ({
      left: overrides.left ?? 0,
      right: overrides.right ?? 0,
      top: overrides.top ?? 0,
      bottom: overrides.bottom ?? 0,
      width: overrides.width ?? 0,
      height: (overrides.bottom ?? 0) - (overrides.top ?? 0),
      x: overrides.left ?? 0,
      y: overrides.top ?? 0,
      toJSON: () => ({})
    }) as DOMRect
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

  it('头部显示品牌名与账号数量', () => {
    const node = renderPromptContent(
      { kind: 'list', candidates: [CANDIDATE, { ...CANDIDATE, itemId: 'i2', itemName: '备用' }] },
      createHandlers()
    ) as HTMLElement

    expect(node.querySelector('.brand')?.textContent).toBe(BRAND_NAME)
    expect(node.querySelector('.count')?.textContent).toBe(accountCountLabel(2))
    expect(accountCountLabel(1)).toBe('1 个账号')
  })

  it('头部图标是内联 data URI，不引用外部资源', () => {
    const node = renderPromptContent(
      { kind: 'list', candidates: [CANDIDATE] },
      createHandlers()
    ) as HTMLElement | null

    const logo = node?.querySelector('img.logo')
    expect(logo?.getAttribute('src')).toMatch(/^data:image\/png;base64,/)
    expect(logo?.getAttribute('src')).not.toContain('chrome-extension://')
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

    const row = node.querySelector('.row') as HTMLElement
    row.dispatchEvent(new Event('click', { bubbles: true }))
    expect(handlers.onPick).toHaveBeenCalledWith(CANDIDATE)
  })

  it('提示状态显示文案', () => {
    const node = renderPromptContent({ kind: 'notice', message: '填充失败' }, createHandlers())
    expect(node?.textContent).toBe('填充失败')
  })

  it('填充中状态显示进行中', () => {
    const node = renderPromptContent({ kind: 'busy' }, createHandlers())
    expect(node?.textContent).toBe('正在填充…')
  })
})

describe('resolvePanelWidth', () => {
  it('宽度固定为紧凑宽度', () => {
    expect(resolvePanelWidth(VIEWPORT.width)).toBe(280)
  })

  it('视口过窄时收窄到视口内', () => {
    expect(resolvePanelWidth(200)).toBe(184)
  })
})

describe('resolveAnchorRect', () => {
  const panel: PanelSize = { width: 280, height: 160 }

  it('右侧空间充足时贴在字段右侧', () => {
    const position = resolveAnchorRect(fieldRect(), panel, VIEWPORT)

    expect(position.placement).toBe('right')
    expect(position).toEqual({ left: 308, top: 400, width: 280, placement: 'right' })
  })

  it('右侧不足时翻到字段左侧', () => {
    const position = resolveAnchorRect(fieldRect({ left: 700, right: 900 }), panel, VIEWPORT)

    expect(position.placement).toBe('left')
    expect(position.left).toBe(700 - 8 - 280)
    expect(position.left + position.width).toBe(700 - 8)
  })

  it('两侧都不足时放到字段上方', () => {
    const position = resolveAnchorRect(fieldRect({ left: 10, right: 900 }), panel, {
      width: 800,
      height: 768
    })

    expect(position.placement).toBe('above')
    expect(position.top).toBe(400 - 4 - 160)
    expect(position.left).toBe(10)
  })

  it('上方也没有空间时退回字段下方', () => {
    const position = resolveAnchorRect(
      fieldRect({ left: 0, right: 300, top: 20, bottom: 60 }),
      panel,
      { width: 300, height: 300 }
    )

    expect(position.placement).toBe('below')
    expect(position.top).toBe(64)
  })

  it('垂直方向超出视口时平移回收', () => {
    const position = resolveAnchorRect(fieldRect({ top: 700, bottom: 740 }), panel, VIEWPORT)

    expect(position.placement).toBe('right')
    expect(position.top).toBe(VIEWPORT.height - 8 - 160)
  })
})

describe('createPromptController', () => {
  it('初始为隐藏，展示列表后挂载到页面', () => {
    const controller = createPromptController({ doc: document, handlers: createHandlers() })
    expect(controller.state.kind).toBe('hidden')

    controller.showList([CANDIDATE])

    expect(controller.state).toEqual({ kind: 'list', candidates: [CANDIDATE] })
    expect(document.getElementById(INLINE_PROMPT_HOST_ID)).not.toBeNull()
  })

  it('重复 showList 不产生第二个浮层', () => {
    const controller = createPromptController({ doc: document, handlers: createHandlers() })

    controller.showList([CANDIDATE])
    controller.showList([CANDIDATE, CANDIDATE])

    const hosts = document.querySelectorAll(`#${INLINE_PROMPT_HOST_ID}`)
    expect(hosts).toHaveLength(1)
    expect(controller.state.kind).toBe('list')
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

  it('按侧边优先定位，并在滚动后重新定位', () => {
    const anchor = document.createElement('input')
    document.body.append(anchor)
    stubRect(anchor, { left: 100, right: 300, top: 400, bottom: 440, width: 200 })

    const controller = createPromptController({
      doc: document,
      handlers: createHandlers(),
      anchor
    })
    controller.showList([CANDIDATE])

    const host = document.getElementById(INLINE_PROMPT_HOST_ID) as HTMLElement
    // 右侧空间充足：贴在字段右侧、顶部对齐。
    expect(host.style.left).toBe('308px')
    expect(host.style.top).toBe('400px')

    stubRect(anchor, { left: 120, right: 320, top: 300, bottom: 340, width: 200 })
    window.dispatchEvent(new Event('scroll'))

    expect(host.style.left).toBe('328px')
    expect(host.style.top).toBe('300px')
  })

  it('点击浮层外部关闭', () => {
    const handlers = createHandlers()
    const controller = createPromptController({ doc: document, handlers })
    controller.showList([CANDIDATE])

    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))

    expect(handlers.onDismiss).toHaveBeenCalledTimes(1)
  })

  it('点击锚点字段不关闭（留给触发逻辑再次唤出）', () => {
    const handlers = createHandlers()
    const anchor = document.createElement('input')
    document.body.append(anchor)
    const controller = createPromptController({ doc: document, handlers, anchor })
    controller.showList([CANDIDATE])

    anchor.dispatchEvent(new Event('pointerdown', { bubbles: true }))

    expect(handlers.onDismiss).not.toHaveBeenCalled()
  })

  it('按 Esc 关闭', () => {
    const handlers = createHandlers()
    const controller = createPromptController({ doc: document, handlers })
    controller.showList([CANDIDATE])

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

    expect(handlers.onDismiss).toHaveBeenCalledTimes(1)
  })

  it('dispose 清理浮层并回到隐藏', () => {
    const controller = createPromptController({ doc: document, handlers: createHandlers() })
    controller.showList([CANDIDATE])
    controller.dispose()

    expect(controller.state.kind).toBe('hidden')
    expect(document.getElementById(INLINE_PROMPT_HOST_ID)).toBeNull()
  })

  it('匹配结果为空时不显示列表', () => {
    const matches: MatchesResult = { matches: [] }
    const rows = flattenCandidates(matches.matches)
    expect(rows).toHaveLength(0)
  })
})
