import { describe, expect, it } from 'vitest'
import { buildTrayMenu, resolveCloseAction, resolveTrayTooltip } from '../../../main/tray'

describe('buildTrayMenu', () => {
  it('解锁态包含锁定项', () => {
    expect(buildTrayMenu('unlocked')).toEqual(['open', 'lock', 'quit'])
  })

  it('锁定态不含锁定项', () => {
    expect(buildTrayMenu('locked')).toEqual(['open', 'quit'])
  })

  it('欢迎页不含锁定项', () => {
    expect(buildTrayMenu('welcome')).toEqual(['open', 'quit'])
  })

  it('boot 与 welcome 菜单一致', () => {
    expect(buildTrayMenu('boot')).toEqual(buildTrayMenu('welcome'))
  })

  it('顺序恒定：打开在首位，退出在末位', () => {
    for (const status of ['boot', 'welcome', 'locked', 'unlocked'] as const) {
      const items = buildTrayMenu(status)
      expect(items[0]).toBe('open')
      expect(items[items.length - 1]).toBe('quit')
      expect(items).toContain('quit')
    }
  })

  it('未解锁时绝不出现锁定项', () => {
    for (const status of ['boot', 'welcome', 'locked'] as const) {
      expect(buildTrayMenu(status)).not.toContain('lock')
    }
  })
})

describe('resolveTrayTooltip', () => {
  it('解锁态文案', () => {
    expect(resolveTrayTooltip('unlocked')).toBe('钥匣 KeyNest · 已解锁')
  })

  it('锁定态文案', () => {
    expect(resolveTrayTooltip('locked')).toBe('钥匣 KeyNest · 已锁定')
  })

  it('未打开密码库文案', () => {
    expect(resolveTrayTooltip('welcome')).toBe('钥匣 KeyNest · 未打开密码库')
    expect(resolveTrayTooltip('boot')).toBe('钥匣 KeyNest · 未打开密码库')
  })

  it('不含密码库名称、路径或凭据字样', () => {
    // 函数签名不接收库名，这里用典型库名与路径做反向断言。
    const forbidden = ['我的密码库', '.vault', 'C:\\Users', '凭据', 'password']
    for (const status of ['boot', 'welcome', 'locked', 'unlocked'] as const) {
      const tooltip = resolveTrayTooltip(status)
      for (const word of forbidden) {
        expect(tooltip).not.toContain(word)
      }
    }
  })
})

describe('resolveCloseAction', () => {
  it('退出流程中一律放行销毁', () => {
    expect(resolveCloseAction({ quitting: true, closeToTray: true })).toBe('destroy')
    expect(resolveCloseAction({ quitting: true, closeToTray: false })).toBe('destroy')
  })

  it('未退出且开启托盘时隐藏窗口', () => {
    expect(resolveCloseAction({ quitting: false, closeToTray: true })).toBe('hide')
  })

  it('未退出且关闭托盘时销毁窗口', () => {
    expect(resolveCloseAction({ quitting: false, closeToTray: false })).toBe('destroy')
  })
})
