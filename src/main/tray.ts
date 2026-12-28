import type { SessionStatus } from '@shared/types/ipc'

/** 托盘菜单项标识；顺序即显示顺序。 */
export type TrayMenuItemId = 'open' | 'lock' | 'quit'

export const TRAY_MENU_LABELS: Record<TrayMenuItemId, string> = {
  open: '打开主窗口',
  lock: '锁定密码库',
  quit: '退出'
}

/**
 * 会话状态对应的托盘菜单项。
 * `boot` 与 `welcome` 都视为「未打开密码库」，菜单一致。
 * 未解锁时 `lock` 直接不出现（不是置灰）。
 */
export function buildTrayMenu(status: SessionStatus): TrayMenuItemId[] {
  const items: TrayMenuItemId[] = ['open']
  if (status === 'unlocked') items.push('lock')
  items.push('quit')
  return items
}

/**
 * 托盘悬停提示：只含应用名与会话状态。
 * 参数是状态枚举而不是会话快照，从签名上避免把密码库名称带进提示文字。
 */
export function resolveTrayTooltip(status: SessionStatus): string {
  const state = status === 'unlocked' ? '已解锁' : status === 'locked' ? '已锁定' : '未打开密码库'
  return `钥匣 KeyNest · ${state}`
}

/** Electron `MenuItemConstructorOptions` 的最小子集，便于用假实现做单元测试。 */
export interface TrayMenuTemplateItem {
  label: string
  click: () => void
}

/** 菜单实例的不透明句柄；调用方不读取其字段。 */
export type MenuLike = object

export interface TrayLike {
  setToolTip(text: string): void
  setContextMenu(menu: MenuLike): void
  on(event: 'click', listener: () => void): void
  destroy(): void
}

export interface TrayConstructor {
  new (iconPath: string): TrayLike
}

export interface TrayMenuAdapter {
  buildFromTemplate(items: TrayMenuTemplateItem[]): MenuLike
}

export interface TrayServiceOptions {
  /** 托盘图标绝对路径；复用窗口图标资源。 */
  iconPath: string
  Tray: TrayConstructor
  Menu: TrayMenuAdapter
  getSessionStatus: () => SessionStatus
  onOpenWindow: () => void
  onLock: () => void
  onQuit: () => void
}

/**
 * 系统托盘服务。只读取会话状态枚举，不接触密码库内容、路径或密钥。
 * `start()` 失败时抛出，由调用方降级为「无托盘」，不影响应用启动。
 */
export class TrayService {
  private readonly options: TrayServiceOptions
  private tray: TrayLike | null = null

  constructor(options: TrayServiceOptions) {
    this.options = options
  }

  start(): void {
    const tray = new this.options.Tray(this.options.iconPath)
    tray.on('click', () => this.options.onOpenWindow())
    this.tray = tray
    this.refresh()
  }

  /** 按当前会话状态重建菜单与提示文字；每次全量重建，不做差异比较。 */
  refresh(): void {
    if (!this.tray) return
    const status = this.options.getSessionStatus()
    this.tray.setToolTip(resolveTrayTooltip(status))
    this.tray.setContextMenu(
      this.options.Menu.buildFromTemplate(this.buildTemplate(buildTrayMenu(status)))
    )
  }

  dispose(): void {
    this.tray?.destroy()
    this.tray = null
  }

  private buildTemplate(items: readonly TrayMenuItemId[]): TrayMenuTemplateItem[] {
    return items.map((id) => ({
      label: TRAY_MENU_LABELS[id],
      click: () => this.dispatch(id)
    }))
  }

  private dispatch(id: TrayMenuItemId): void {
    if (id === 'lock') {
      this.options.onLock()
      return
    }
    if (id === 'quit') {
      this.options.onQuit()
      return
    }
    this.options.onOpenWindow()
  }
}

/**
 * 关闭窗口时应执行的动作。
 * `quitting` 为真说明清理链已在执行，必须放行销毁，否则进程卡在退出前。
 */
export function resolveCloseAction(input: {
  quitting: boolean
  closeToTray: boolean
}): 'destroy' | 'hide' {
  if (input.quitting) return 'destroy'
  return input.closeToTray ? 'hide' : 'destroy'
}
