import { describe, expect, it, vi } from 'vitest'
import type { ThemeMode } from '@shared/types/settings'
import {
  applyNativeTheme,
  prepareStartupTheme,
  resolveNativeThemeSource,
  resolveWindowBackgroundColor
} from '../../../main/theme'

/** 模拟 Electron nativeTheme：设置 themeSource 会立即改变 shouldUseDarkColors。 */
class FakeNativeTheme {
  private source: ThemeMode = 'system'
  readonly events: string[] = []

  constructor(private readonly systemDark: boolean) {}

  get themeSource(): ThemeMode {
    return this.source
  }

  set themeSource(value: ThemeMode) {
    this.source = value
    this.events.push(`theme:${value}`)
  }

  get shouldUseDarkColors(): boolean {
    if (this.source === 'dark') return true
    if (this.source === 'light') return false
    return this.systemDark
  }
}

describe('原生主题来源', () => {
  it.each(['light', 'dark', 'system'] as const)('偏好 %s 原样传给 nativeTheme', (preference) => {
    expect(resolveNativeThemeSource(preference)).toBe(preference)
  })
})

describe('applyNativeTheme', () => {
  it('显式深色在系统浅色下仍解析为深色', () => {
    const nativeTheme = new FakeNativeTheme(false)
    expect(applyNativeTheme(nativeTheme, 'dark')).toBe('dark')
    expect(nativeTheme.themeSource).toBe('dark')
  })

  it('显式浅色在系统深色下仍解析为浅色', () => {
    const nativeTheme = new FakeNativeTheme(true)
    expect(applyNativeTheme(nativeTheme, 'light')).toBe('light')
    expect(nativeTheme.themeSource).toBe('light')
  })

  it('跟随系统按操作系统深浅解析', () => {
    expect(applyNativeTheme(new FakeNativeTheme(true), 'system')).toBe('dark')
    expect(applyNativeTheme(new FakeNativeTheme(false), 'system')).toBe('light')
  })
})

describe('窗口背景色', () => {
  it('与生效主题的页面底色一致', () => {
    expect(resolveWindowBackgroundColor('dark')).toBe('#181511')
    expect(resolveWindowBackgroundColor('light')).toBe('#F7F5F0')
  })
})

describe('prepareStartupTheme', () => {
  it('先应用原生主题，再创建窗口并使用同一生效主题的背景色', () => {
    const nativeTheme = new FakeNativeTheme(false)
    const createWindow = vi.fn((backgroundColor: string) => {
      nativeTheme.events.push(`window:${backgroundColor}`)
      return { backgroundColor }
    })

    // 复现 index.ts 的启动顺序：先解析主题与背景，再用返回值创建窗口。
    const startup = prepareStartupTheme(nativeTheme, 'dark')
    createWindow(startup.backgroundColor)

    expect(startup.resolved).toBe('dark')
    expect(startup.backgroundColor).toBe('#181511')
    expect(nativeTheme.events).toEqual(['theme:dark', 'window:#181511'])
  })
})
