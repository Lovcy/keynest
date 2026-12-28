import { THEME_BACKGROUND_COLORS } from '@shared/constants'
import { resolveEffectiveTheme } from '@shared/theme'
import type { ResolvedTheme, ThemeMode } from '@shared/types/settings'

/** Electron `nativeTheme` 中本模块实际依赖的部分，便于注入测试。 */
export interface NativeThemeLike {
  themeSource: ThemeMode
  readonly shouldUseDarkColors: boolean
}

/** 用户偏好直接作为 Electron 原生主题来源。 */
export function resolveNativeThemeSource(preference: ThemeMode): ThemeMode {
  return preference
}

/** 原生窗口背景取生效主题对应的页面底色，与渲染层 `--paper` 一致。 */
export function resolveWindowBackgroundColor(resolved: ResolvedTheme): string {
  return THEME_BACKGROUND_COLORS[resolved]
}

/**
 * 应用原生主题并返回本次生效主题。
 * `nativeTheme.themeSource` 会同步改变 `shouldUseDarkColors`，因此可立即读取。
 */
export function applyNativeTheme(
  nativeTheme: NativeThemeLike,
  preference: ThemeMode
): ResolvedTheme {
  nativeTheme.themeSource = resolveNativeThemeSource(preference)
  return resolveEffectiveTheme(preference, nativeTheme.shouldUseDarkColors)
}

export interface StartupThemeResult {
  resolved: ResolvedTheme
  backgroundColor: string
}

/**
 * 启动时先应用原生主题，再计算窗口背景色；调用方必须在创建窗口前使用返回值。
 */
export function prepareStartupTheme(
  nativeTheme: NativeThemeLike,
  preference: ThemeMode
): StartupThemeResult {
  const resolved = applyNativeTheme(nativeTheme, preference)
  return { resolved, backgroundColor: resolveWindowBackgroundColor(resolved) }
}
