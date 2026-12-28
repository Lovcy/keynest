import type { ResolvedTheme, ThemeMode } from './types/settings'

/**
 * 把用户偏好解析成生效主题：显式偏好优先，`system` 取操作系统深浅。
 * 主进程与渲染进程共用，保证两侧判断一致。
 */
export function resolveEffectiveTheme(
  preference: ThemeMode,
  systemPrefersDark: boolean
): ResolvedTheme {
  if (preference === 'dark') return 'dark'
  if (preference === 'light') return 'light'
  return systemPrefersDark ? 'dark' : 'light'
}
