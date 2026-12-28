import { resolveEffectiveTheme } from '@shared/theme'
import type { ResolvedTheme, ThemeMode } from './tokens'

/**
 * 把用户偏好解析成生效主题：显式偏好优先，`system` 取操作系统深浅。
 * 规则与主进程共用 `@shared/theme`，渲染层只负责取系统深浅信号。
 */
export function resolveTheme(preference: ThemeMode, systemPrefersDark: boolean): ResolvedTheme {
  return resolveEffectiveTheme(preference, systemPrefersDark)
}
