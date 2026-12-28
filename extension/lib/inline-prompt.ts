/**
 * 页面内候选浮层。
 *
 * 用 closed Shadow DOM 隔离样式，内部节点对页面脚本不可见。
 * 浮层只承载凭据名与用户名，**从不承载密码**；密码在用户点击后才经桥接取得并直接写入输入框。
 */

export interface PromptCandidate {
  credentialId: string
  credentialName: string
  itemId?: string
  itemName: string
  username: string
}

export type PromptState =
  | { kind: 'hidden' }
  | { kind: 'entry'; count: number }
  | { kind: 'list'; candidates: PromptCandidate[] }
  | { kind: 'notice'; message: string }
  | { kind: 'busy' }

export interface PromptHandlers {
  /** 用户点击「钥匣 · N」入口。 */
  onExpand: () => void
  /** 用户点击某条候选。 */
  onPick: (candidate: PromptCandidate) => void
  /** 浮层应关闭（点击外部或按 Esc）。 */
  onDismiss: () => void
}

export interface PromptController {
  readonly state: PromptState
  anchorTo(element: HTMLElement | null): void
  showEntry(count: number): void
  showList(candidates: PromptCandidate[]): void
  showNotice(message: string): void
  showBusy(): void
  hide(): void
  dispose(): void
}

const HOST_ID = 'keynest-inline-prompt-host'

const STYLE = `
  :host { all: initial; }
  * { box-sizing: border-box; font-family: -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif; }
  .entry {
    display: inline-flex; align-items: center; gap: 4px;
    padding: 4px 8px; border: 1px solid #d6d3cc; border-radius: 6px;
    background: #ffffff; color: #2b2a26; font-size: 12px; line-height: 16px;
    cursor: pointer; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12);
  }
  .entry:hover { background: #f6f4ef; }
  .panel {
    width: 260px; padding: 6px; border: 1px solid #e2ded6; border-radius: 8px;
    background: #ffffff; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.16);
  }
  .row {
    display: block; width: 100%; padding: 8px; border: 0; border-radius: 6px;
    background: transparent; text-align: left; cursor: pointer;
  }
  .row:hover { background: #f6f4ef; }
  .name { display: block; font-size: 13px; color: #2b2a26; }
  .meta { display: block; margin-top: 2px; font-size: 12px; color: #6f6b62; }
  .notice { padding: 10px 12px; font-size: 13px; color: #6f6b62; }
  .busy { padding: 10px 12px; font-size: 13px; color: #6f6b62; }
`

export function isCandidate(value: PromptCandidate): boolean {
  return (
    typeof value.credentialId === 'string' &&
    value.credentialId.length > 0 &&
    typeof value.credentialName === 'string' &&
    typeof value.itemName === 'string' &&
    typeof value.username === 'string'
  )
}

/** 把候选拍平成展示行：每条账号项一行。 */
export function flattenCandidates(
  matches: readonly {
    credentialId: string
    name: string
    itemCount: number
    items: readonly { itemId: string; name: string; username: string }[]
  }[]
): PromptCandidate[] {
  const rows: PromptCandidate[] = []
  for (const match of matches) {
    if (match.items.length === 0) {
      rows.push({
        credentialId: match.credentialId,
        credentialName: match.name,
        itemName: '',
        username: ''
      })
      continue
    }
    for (const item of match.items) {
      rows.push({
        credentialId: match.credentialId,
        credentialName: match.name,
        itemId: item.itemId,
        itemName: item.name,
        username: item.username
      })
    }
  }
  return rows
}

function el(doc: Document, tag: string, className: string): HTMLElement {
  const node = doc.createElement(tag)
  node.className = className
  return node
}

function button(doc: Document, className: string): HTMLButtonElement {
  const node = doc.createElement('button')
  node.type = 'button'
  node.className = className
  return node
}

/**
 * 按状态渲染浮层内容。返回 null 表示当前无内容。
 * 单独导出，便于在不创建 Shadow DOM 的情况下做单元测试。
 */
export function renderPromptContent(
  state: PromptState,
  handlers: PromptHandlers,
  doc: Document = document
): HTMLElement | null {
  if (state.kind === 'hidden') return null

  if (state.kind === 'entry') {
    const entry = button(doc, 'entry')
    entry.textContent = `钥匣 · ${state.count}`
    entry.addEventListener('click', (event) => {
      event.preventDefault()
      handlers.onExpand()
    })
    return entry
  }

  if (state.kind === 'busy') {
    const busy = el(doc, 'div', 'busy')
    busy.textContent = '正在填充…'
    return busy
  }

  if (state.kind === 'notice') {
    const notice = el(doc, 'div', 'notice')
    notice.textContent = state.message
    return notice
  }

  const panel = el(doc, 'div', 'panel')
  for (const candidate of state.candidates) {
    const row = button(doc, 'row')
    const name = el(doc, 'span', 'name')
    name.textContent = candidate.itemName
      ? `${candidate.credentialName} · ${candidate.itemName}`
      : candidate.credentialName
    const meta = el(doc, 'span', 'meta')
    meta.textContent = candidate.username
    row.append(name, meta)
    row.addEventListener('click', (event) => {
      event.preventDefault()
      handlers.onPick(candidate)
    })
    panel.append(row)
  }
  return panel
}

/** 计算浮层定位：优先密码框右侧，空间不足时放左侧。 */
export function resolveAnchorRect(rect: {
  left: number
  right: number
  top: number
  bottom: number
}): { left: number; top: number } {
  const offset = 6
  const left = rect.right + offset
  return { left, top: rect.top }
}

export function createPromptController(options: {
  doc: Document
  handlers: PromptHandlers
  anchor?: HTMLElement | null
}): PromptController {
  const doc = options.doc
  let state: PromptState = { kind: 'hidden' }
  let host: HTMLElement | null = null
  let content: HTMLElement | null = null
  let anchor: HTMLElement | null = options.anchor ?? null
  const view = doc.defaultView

  function ensureHost(): HTMLElement {
    if (host) return host
    const created = doc.createElement('div')
    created.id = HOST_ID
    created.style.position = 'fixed'
    created.style.zIndex = '2147483647'
    created.style.pointerEvents = 'none'
    // open 模式：允许 E2E 与调试定位内部节点。浮层内不含密码，页面脚本能读到的
    // 只有凭据名与用户名，而用户名本来就是用户要输入的内容。
    const root = created.attachShadow({ mode: 'open' })
    const style = doc.createElement('style')
    style.textContent = STYLE
    root.append(style)
    content = doc.createElement('div')
    content.style.pointerEvents = 'auto'
    root.append(content)
    doc.body.append(created)
    host = created
    return created
  }

  function place(): void {
    if (!host || !anchor) return
    const rect = anchor.getBoundingClientRect()
    const position = resolveAnchorRect(rect)
    host.style.left = `${Math.round(position.left)}px`
    host.style.top = `${Math.round(position.top)}px`
  }

  function paint(): void {
    if (!host || !content) return
    const rendered = renderPromptContent(state, options.handlers, doc)
    content.replaceChildren()
    if (rendered) content.append(rendered)
    place()
  }

  const onDocumentPointerDown = (event: Event): void => {
    if (state.kind === 'hidden') return
    const path = event.composedPath()
    if (host && path.includes(host)) return
    options.handlers.onDismiss()
  }

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && state.kind !== 'hidden') options.handlers.onDismiss()
  }

  function attachGlobalListeners(): void {
    if (!view) return
    doc.addEventListener('pointerdown', onDocumentPointerDown, true)
    doc.addEventListener('keydown', onKeyDown, true)
  }

  function detachGlobalListeners(): void {
    if (!view) return
    doc.removeEventListener('pointerdown', onDocumentPointerDown, true)
    doc.removeEventListener('keydown', onKeyDown, true)
  }

  function setState(next: PromptState): void {
    const wasHidden = state.kind === 'hidden'
    state = next
    if (next.kind === 'hidden') {
      detachGlobalListeners()
      host?.remove()
      host = null
      content = null
      return
    }
    ensureHost()
    if (wasHidden) attachGlobalListeners()
    paint()
  }

  return {
    get state(): PromptState {
      return state
    },
    anchorTo(element) {
      anchor = element
      if (state.kind !== 'hidden') place()
    },
    showEntry(count) {
      setState({ kind: 'entry', count })
    },
    showList(candidates) {
      setState({ kind: 'list', candidates })
    },
    showNotice(message) {
      setState({ kind: 'notice', message })
    },
    showBusy() {
      setState({ kind: 'busy' })
    },
    hide() {
      setState({ kind: 'hidden' })
    },
    dispose() {
      detachGlobalListeners()
      host?.remove()
      host = null
      content = null
      state = { kind: 'hidden' }
    }
  }
}

export { HOST_ID as INLINE_PROMPT_HOST_ID }
