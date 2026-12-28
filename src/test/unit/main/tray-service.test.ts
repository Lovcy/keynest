import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionStatus } from '@shared/types/ipc'
import {
  TrayService,
  type MenuLike,
  type TrayConstructor,
  type TrayLike,
  type TrayMenuAdapter,
  type TrayMenuTemplateItem
} from '../../../main/tray'

class FakeTray implements TrayLike {
  static instances: FakeTray[] = []

  readonly tooltips: string[] = []
  readonly menus: TrayMenuTemplateItem[][] = []
  clickListener: (() => void) | null = null
  destroyCount = 0

  constructor(readonly iconPath: string) {
    FakeTray.instances.push(this)
  }

  setToolTip(text: string): void {
    this.tooltips.push(text)
  }

  setContextMenu(menu: MenuLike): void {
    const items = (menu as { items: TrayMenuTemplateItem[] }).items
    this.menus.push(items)
  }

  on(event: 'click', listener: () => void): void {
    if (event === 'click') this.clickListener = listener
  }

  destroy(): void {
    this.destroyCount += 1
  }
}

const FakeTrayConstructor = FakeTray as unknown as TrayConstructor

const menuAdapter: TrayMenuAdapter = {
  buildFromTemplate: (items) => ({ items })
}

interface Harness {
  service: TrayService
  tray: () => FakeTray
  setStatus: (next: SessionStatus) => void
  onOpenWindow: ReturnType<typeof vi.fn>
  onLock: ReturnType<typeof vi.fn>
  onQuit: ReturnType<typeof vi.fn>
}

function createHarness(status: SessionStatus = 'unlocked'): Harness {
  const onOpenWindow = vi.fn()
  const onLock = vi.fn()
  const onQuit = vi.fn()
  let current = status

  const service = new TrayService({
    iconPath: 'C:/app/resources/icon.png',
    Tray: FakeTrayConstructor,
    Menu: menuAdapter,
    getSessionStatus: () => current,
    onOpenWindow,
    onLock,
    onQuit
  })

  return {
    service,
    tray: () => FakeTray.instances[FakeTray.instances.length - 1],
    setStatus: (next) => {
      current = next
    },
    onOpenWindow,
    onLock,
    onQuit
  }
}

beforeEach(() => {
  FakeTray.instances = []
})

describe('TrayService', () => {
  it('start 创建托盘并初始化提示与菜单', () => {
    const harness = createHarness('unlocked')
    harness.service.start()

    expect(FakeTray.instances).toHaveLength(1)
    expect(harness.tray().iconPath).toBe('C:/app/resources/icon.png')
    expect(harness.tray().tooltips).toEqual(['钥匣 KeyNest · 已解锁'])
    expect(harness.tray().clickListener).not.toBeNull()
  })

  it('refresh 每次全量重建菜单与提示', () => {
    const harness = createHarness('locked')
    harness.service.start()
    harness.service.refresh()

    const tray = harness.tray()
    expect(tray.menus).toHaveLength(2)
    expect(tray.tooltips).toHaveLength(2)
    expect(tray.menus[1].map((item) => item.label)).toEqual(['打开主窗口', '退出'])
  })

  it('状态从锁定变为解锁后菜单出现锁定项', () => {
    const harness = createHarness('locked')
    harness.service.start()
    harness.setStatus('unlocked')
    harness.service.refresh()

    expect(harness.tray().menus[1].map((item) => item.label)).toEqual([
      '打开主窗口',
      '锁定密码库',
      '退出'
    ])
    expect(harness.tray().tooltips[1]).toBe('钥匣 KeyNest · 已解锁')
  })

  it('左键单击触发恢复窗口', () => {
    const harness = createHarness('unlocked')
    harness.service.start()

    harness.tray().clickListener?.()
    expect(harness.onOpenWindow).toHaveBeenCalledTimes(1)
  })

  it('菜单点击分别触发对应回调', () => {
    const harness = createHarness('unlocked')
    harness.service.start()

    const items = harness.tray().menus[0]
    items.find((item) => item.label === '打开主窗口')?.click()
    items.find((item) => item.label === '锁定密码库')?.click()
    items.find((item) => item.label === '退出')?.click()

    expect(harness.onOpenWindow).toHaveBeenCalledTimes(1)
    expect(harness.onLock).toHaveBeenCalledTimes(1)
    expect(harness.onQuit).toHaveBeenCalledTimes(1)
  })

  it('未解锁时模板中不存在锁定项', () => {
    const harness = createHarness('welcome')
    harness.service.start()

    const labels = harness.tray().menus[0].map((item) => item.label)
    expect(labels).toEqual(['打开主窗口', '退出'])
    expect(labels).not.toContain('锁定密码库')
  })

  it('dispose 销毁托盘且幂等', () => {
    const harness = createHarness('unlocked')
    harness.service.start()
    harness.service.dispose()
    harness.service.dispose()

    expect(harness.tray().destroyCount).toBe(1)
  })

  it('dispose 之后 refresh 不抛错也不再操作托盘', () => {
    const harness = createHarness('unlocked')
    harness.service.start()
    harness.service.dispose()

    expect(() => harness.service.refresh()).not.toThrow()
    expect(harness.tray().tooltips).toHaveLength(1)
  })

  it('构造函数抛错时向上抛出，不留下半初始化状态', () => {
    class ThrowingTray {
      constructor() {
        throw new Error('tray unavailable')
      }
    }

    const service = new TrayService({
      iconPath: 'C:/app/resources/icon.png',
      Tray: ThrowingTray as unknown as TrayConstructor,
      Menu: menuAdapter,
      getSessionStatus: () => 'welcome',
      onOpenWindow: vi.fn(),
      onLock: vi.fn(),
      onQuit: vi.fn()
    })

    expect(() => service.start()).toThrow('tray unavailable')
    expect(() => service.refresh()).not.toThrow()
    expect(() => service.dispose()).not.toThrow()
  })
})
