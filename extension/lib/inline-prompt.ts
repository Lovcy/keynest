/**
 * 页面内候选浮层。
 *
 * 用 closed Shadow DOM 隔离样式，内部节点对页面脚本不可见。
 * 浮层只承载凭据名与用户名，**从不承载密码**；密码在用户点击后才经桥接取得并直接写入输入框。
 */
import brandIconUrl from '../public/icons/icon-48.png?inline'

export interface PromptCandidate {
  credentialId: string
  credentialName: string
  itemId?: string
  itemName: string
  username: string
}

export type PromptState =
  | { kind: 'hidden' }
  | { kind: 'list'; candidates: PromptCandidate[] }
  | { kind: 'notice'; message: string }
  | { kind: 'busy' }

export interface PromptHandlers {
  /** 用户点击某条候选。 */
  onPick: (candidate: PromptCandidate) => void
  /** 浮层应关闭（点击外部或按 Esc）。 */
  onDismiss: () => void
}

export interface PromptController {
  readonly state: PromptState
  anchorTo(element: HTMLElement | null): void
  showList(candidates: PromptCandidate[]): void
  showNotice(message: string): void
  showBusy(): void
  hide(): void
  dispose(): void
}

/** 头部品牌名与桌面端 `APP_NAME` 保持一致。 */
export const BRAND_NAME = '钥匣 · KeyNest'

export function accountCountLabel(count: number): string {
  return `${count} 个账号`
}

const HOST_ID = 'keynest-inline-prompt-host'

/**
 * 配色与圆角取自 `src/renderer/src/theme/tokens.ts` 的浅色 Token，两处保持一致：
 * 主题色 `#B98743` 只出现在顶部强调线与图标上，其余界面保持中性。
 */
const STYLE = `
  :host { all: initial; }
  * { box-sizing: border-box; font-family: "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", system-ui, -apple-system, sans-serif; }
  .panel {
    overflow: hidden; border: 1px solid #E7E3DC; border-top: 2px solid #B98743;
    border-radius: 10px; background: #FFFFFF;
    box-shadow: 0 10px 28px rgb(52 47 40 / 12%);
  }
  .header {
    display: flex; align-items: center; gap: 8px;
    padding: 8px 10px; background: #FDFBF7; border-bottom: 1px solid #F0ECE4;
  }
  .logo { display: block; flex: 0 0 auto; width: 20px; height: 20px; border-radius: 5px; }
  .brand { font-size: 12px; font-weight: 600; letter-spacing: 0.01em; color: #342F28; }
  .count { margin-left: auto; font-size: 11px; color: #8C877E; white-space: nowrap; }
  .list { padding: 6px; }
  .row {
    display: block; width: 100%; padding: 7px 9px; border: 0; border-radius: 7px;
    background: transparent; text-align: left; cursor: pointer; font: inherit; color: inherit;
  }
  .row:hover { background: #FBF8F2; }
  .name {
    display: block; font-size: 13px; font-weight: 500; line-height: 18px; color: #342F28;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .meta {
    display: block; margin-top: 1px; font-size: 12px; line-height: 17px; color: #6B665E;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .notice { padding: 10px 12px; background: #FFFFFF; font-size: 13px; color: #6B665E; }
  .busy { padding: 10px 12px; background: #FFFFFF; font-size: 13px; color: #6B665E; }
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

function renderHeader(doc: Document, count: number): HTMLElement {
  const header = el(doc, 'div', 'header')

  const logo = doc.createElement('img')
  logo.className = 'logo'
  logo.src = brandIconUrl
  logo.alt = ''
  logo.setAttribute('aria-hidden', 'true')

  const brand = el(doc, 'span', 'brand')
  brand.textContent = BRAND_NAME

  const badge = el(doc, 'span', 'count')
  badge.textContent = accountCountLabel(count)

  header.append(logo, brand, badge)
  return header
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
  panel.append(renderHeader(doc, state.candidates.length))

  const list = el(doc, 'div', 'list')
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
    list.append(row)
  }
  panel.append(list)
  return panel
}

/** 侧边间距：浏览器原生下拉占着字段下方，浮层优先落在字段侧面。 */
export const PROMPT_SIDE_GAP = 8
/** 上下间距。 */
export const PROMPT_GAP = 4
/** 紧凑固定宽度，长用户名由 CSS 省略号截断。 */
export const PROMPT_WIDTH = 280
export const PROMPT_VIEWPORT_MARGIN = 8

export interface FieldRect {
  left: number
  right: number
  top: number
  bottom: number
  width: number
}

export interface PanelSize {
  width: number
  height: number
}

export interface ViewportSize {
  width: number
  height: number
}

/** 浮层最终落在字段的哪一侧。 */
export type PanelPlacement = 'right' | 'left' | 'above' | 'below'

export interface PanelPosition {
  left: number
  top: number
  width: number
  placement: PanelPlacement
}

/** 浮层宽度固定，只在视口过窄时收窄。 */
export function resolvePanelWidth(viewportWidth: number): number {
  // 视口窄到放不下固定宽度时以视口为准，宁可让浮层变窄也不要溢出屏幕。
  return Math.min(PROMPT_WIDTH, Math.max(viewportWidth - PROMPT_VIEWPORT_MARGIN * 2, 1))
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max))
}

/**
 * 计算浮层定位。
 *
 * 浏览器原生密码管理器下拉始终出现在字段下方、宽度贴字段，且盖在页面之上，
 * 因此顺序固定为：右侧 → 左侧 → 上方 → 下方，尽量不与它重叠。
 */
export function resolveAnchorRect(
  field: FieldRect,
  panel: PanelSize,
  viewport: ViewportSize
): PanelPosition {
  const width = resolvePanelWidth(viewport.width)
  const maxLeft = viewport.width - PROMPT_VIEWPORT_MARGIN - width
  const maxTop = viewport.height - PROMPT_VIEWPORT_MARGIN - panel.height
  const top = clamp(field.top, PROMPT_VIEWPORT_MARGIN, Math.max(maxTop, PROMPT_VIEWPORT_MARGIN))
  const alignedLeft = clamp(
    field.left,
    PROMPT_VIEWPORT_MARGIN,
    Math.max(maxLeft, PROMPT_VIEWPORT_MARGIN)
  )

  if (field.right + PROMPT_SIDE_GAP <= maxLeft) {
    return { left: field.right + PROMPT_SIDE_GAP, top, width, placement: 'right' }
  }

  const leftSide = field.left - PROMPT_SIDE_GAP - width
  if (leftSide >= PROMPT_VIEWPORT_MARGIN) {
    return { left: leftSide, top, width, placement: 'left' }
  }

  const above = field.top - PROMPT_GAP - panel.height
  if (above >= PROMPT_VIEWPORT_MARGIN) {
    return { left: alignedLeft, top: above, width, placement: 'above' }
  }

  const below = clamp(
    field.bottom + PROMPT_GAP,
    PROMPT_VIEWPORT_MARGIN,
    Math.max(maxTop, PROMPT_VIEWPORT_MARGIN)
  )
  return { left: alignedLeft, top: below, width, placement: 'below' }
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
    if (!host || !content || !anchor) return
    const viewport: ViewportSize = {
      width: view?.innerWidth ?? 0,
      height: view?.innerHeight ?? 0
    }
    const field = anchor.getBoundingClientRect()
    // 宽度固定，先定宽测高，再按侧边优先的顺序选位置。
    const width = resolvePanelWidth(viewport.width)
    content.style.width = `${Math.round(width)}px`
    const measured = content.getBoundingClientRect()
    const position = resolveAnchorRect(field, { width, height: measured.height }, viewport)
    content.style.width = `${Math.round(position.width)}px`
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
    // 点回锚点字段是「再次唤出」，由触发逻辑处理，不能在这里关闭。
    if (anchor && path.includes(anchor)) return
    options.handlers.onDismiss()
  }

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && state.kind !== 'hidden') options.handlers.onDismiss()
  }

  function attachGlobalListeners(): void {
    if (!view) return
    doc.addEventListener('pointerdown', onDocumentPointerDown, true)
    doc.addEventListener('keydown', onKeyDown, true)
    // 字段随页面滚动或窗口缩放移动时，浮层跟着走。
    view.addEventListener('scroll', place, true)
    view.addEventListener('resize', place)
  }

  function detachGlobalListeners(): void {
    if (!view) return
    doc.removeEventListener('pointerdown', onDocumentPointerDown, true)
    doc.removeEventListener('keydown', onKeyDown, true)
    view.removeEventListener('scroll', place, true)
    view.removeEventListener('resize', place)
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
