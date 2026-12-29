import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  uiTokens,
  uiTokensDark,
  workbenchTheme,
  workbenchThemeDark
} from '../../../renderer/src/theme/tokens'

const css = readFileSync(resolve(process.cwd(), 'src/renderer/src/styles/global.css'), 'utf8')

function cssBlock(selector: string): string {
  const start = css.indexOf(selector)
  if (start < 0) throw new Error(`missing css block ${selector}`)
  const open = css.indexOf('{', start)
  const end = css.indexOf('}', open)
  return css.slice(open + 1, end)
}

const lightBlock = cssBlock(':root {')
const darkBlock = cssBlock(":root[data-resolved-theme='dark']")

function cssVarIn(block: string, name: string): string {
  const match = block.match(new RegExp(`(?:^|\\s)${name}:\\s*([^;]+);`))
  if (!match?.[1]) throw new Error(`missing css variable ${name}`)
  return match[1].trim().toLowerCase()
}

function cssVar(name: string): string {
  return cssVarIn(lightBlock, name)
}

describe('UI Token 一致性', () => {
  it('CSS 变量与设计 Token 使用同一组颜色', () => {
    expect(cssVar('--paper')).toBe(uiTokens.color.page.toLowerCase())
    expect(cssVar('--surface')).toBe(uiTokens.color.surface.toLowerCase())
    expect(cssVar('--surface-muted')).toBe(uiTokens.color.surfaceMuted.toLowerCase())
    expect(cssVar('--line')).toBe(uiTokens.color.line.toLowerCase())
    expect(cssVar('--line-soft')).toBe(uiTokens.color.lineSoft.toLowerCase())
    expect(cssVar('--brass-500')).toBe(uiTokens.color.brand.toLowerCase())
    expect(cssVar('--brass-600')).toBe(uiTokens.color.brandHover.toLowerCase())
    expect(cssVar('--brass-700')).toBe(uiTokens.color.brandActive.toLowerCase())
    expect(cssVar('--brass-200')).toBe(uiTokens.color.brandBorder.toLowerCase())
    expect(cssVar('--brass-100')).toBe(uiTokens.color.brandTint.toLowerCase())
    expect(cssVar('--selected')).toBe(uiTokens.color.brandSoft.toLowerCase())
    expect(cssVar('--text-900')).toBe(uiTokens.color.textPrimary.toLowerCase())
    expect(cssVar('--text-600')).toBe(uiTokens.color.textSecondary.toLowerCase())
    expect(cssVar('--text-tertiary')).toBe(uiTokens.color.textTertiary.toLowerCase())
    expect(cssVar('--success')).toBe(uiTokens.color.success.toLowerCase())
    expect(cssVar('--success-bg')).toBe(uiTokens.color.successBg.toLowerCase())
    expect(cssVar('--success-border')).toBe(uiTokens.color.successBorder.toLowerCase())
    expect(cssVar('--warning')).toBe(uiTokens.color.warning.toLowerCase())
    expect(cssVar('--warning-bg')).toBe(uiTokens.color.warningBg.toLowerCase())
    expect(cssVar('--warning-border')).toBe(uiTokens.color.warningBorder.toLowerCase())
    expect(cssVar('--danger')).toBe(uiTokens.color.danger.toLowerCase())
    expect(cssVar('--danger-bg')).toBe(uiTokens.color.dangerBg.toLowerCase())
    expect(cssVar('--danger-border')).toBe(uiTokens.color.dangerBorder.toLowerCase())
    expect(cssVar('--info')).toBe(uiTokens.color.info.toLowerCase())
    expect(cssVar('--info-bg')).toBe(uiTokens.color.infoBg.toLowerCase())
    expect(cssVar('--info-border')).toBe(uiTokens.color.infoBorder.toLowerCase())
  })

  it('CSS 变量与设计 Token 使用同一组圆角与阴影', () => {
    expect(cssVar('--radius-xs')).toBe(`${uiTokens.radius.xs}px`)
    expect(cssVar('--radius-sm')).toBe(`${uiTokens.radius.sm}px`)
    expect(cssVar('--radius-md')).toBe(`${uiTokens.radius.md}px`)
    expect(cssVar('--radius-lg')).toBe(`${uiTokens.radius.lg}px`)
    expect(cssVar('--radius-xl')).toBe(`${uiTokens.radius.xl}px`)
    expect(cssVar('--shadow-card')).toBe(uiTokens.shadow.card.toLowerCase())
    expect(cssVar('--shadow-overlay')).toBe(uiTokens.shadow.overlay.toLowerCase())
  })

  it('Ant Design 主题引用同一品牌色与语义色', () => {
    expect(workbenchTheme.token?.colorPrimary).toBe(uiTokens.color.brandHover)
    expect(workbenchTheme.token?.colorLink).toBe(uiTokens.color.brandHover)
    expect(workbenchTheme.token?.colorSuccess).toBe(uiTokens.color.success)
    expect(workbenchTheme.token?.colorWarning).toBe(uiTokens.color.warning)
    expect(workbenchTheme.token?.colorError).toBe(uiTokens.color.danger)
    expect(workbenchTheme.token?.colorTextPlaceholder).toBe(uiTokens.color.textPlaceholder)
    expect(workbenchTheme.token?.colorBgLayout).toBe(uiTokens.color.page)
    expect(workbenchTheme.token?.colorBgContainer).toBe(uiTokens.color.surface)
  })

  it('侧栏 CSS 变量与设计 Token 使用同一组颜色', () => {
    expect(cssVar('--rail-bg')).toBe(uiTokens.rail.bg.toLowerCase())
    expect(cssVar('--rail-bg-hover')).toBe(uiTokens.rail.bgHover.toLowerCase())
    expect(cssVar('--rail-bg-active')).toBe(uiTokens.rail.bgActive.toLowerCase())
    expect(cssVar('--rail-text')).toBe(uiTokens.rail.text.toLowerCase())
    expect(cssVar('--rail-text-muted')).toBe(uiTokens.rail.textMuted.toLowerCase())
    expect(cssVar('--rail-icon')).toBe(uiTokens.rail.icon.toLowerCase())
    expect(cssVar('--rail-border')).toBe(uiTokens.rail.border.toLowerCase())
    expect(cssVar('--rail-danger')).toBe(uiTokens.rail.danger.toLowerCase())
    expect(cssVar('--rail-danger-bg')).toBe(uiTokens.rail.dangerBg.toLowerCase())
  })
})

describe('深色 UI Token 一致性', () => {
  const darkVar = (name: string): string => cssVarIn(darkBlock, name)

  it('深色块变量与 uiTokensDark 使用同一组颜色', () => {
    expect(darkVar('--paper')).toBe(uiTokensDark.color.page.toLowerCase())
    expect(darkVar('--surface')).toBe(uiTokensDark.color.surface.toLowerCase())
    expect(darkVar('--surface-muted')).toBe(uiTokensDark.color.surfaceMuted.toLowerCase())
    expect(darkVar('--line')).toBe(uiTokensDark.color.line.toLowerCase())
    expect(darkVar('--line-soft')).toBe(uiTokensDark.color.lineSoft.toLowerCase())
    expect(darkVar('--brass-500')).toBe(uiTokensDark.color.brand.toLowerCase())
    expect(darkVar('--brass-600')).toBe(uiTokensDark.color.brandHover.toLowerCase())
    expect(darkVar('--brass-700')).toBe(uiTokensDark.color.brandActive.toLowerCase())
    expect(darkVar('--brass-200')).toBe(uiTokensDark.color.brandBorder.toLowerCase())
    expect(darkVar('--brass-100')).toBe(uiTokensDark.color.brandTint.toLowerCase())
    expect(darkVar('--selected')).toBe(uiTokensDark.color.brandSoft.toLowerCase())
    expect(darkVar('--text-900')).toBe(uiTokensDark.color.textPrimary.toLowerCase())
    expect(darkVar('--text-600')).toBe(uiTokensDark.color.textSecondary.toLowerCase())
    expect(darkVar('--text-tertiary')).toBe(uiTokensDark.color.textTertiary.toLowerCase())
    expect(darkVar('--text-inverse')).toBe(uiTokensDark.color.textInverse.toLowerCase())
    expect(darkVar('--success')).toBe(uiTokensDark.color.success.toLowerCase())
    expect(darkVar('--success-bg')).toBe(uiTokensDark.color.successBg.toLowerCase())
    expect(darkVar('--success-border')).toBe(uiTokensDark.color.successBorder.toLowerCase())
    expect(darkVar('--warning')).toBe(uiTokensDark.color.warning.toLowerCase())
    expect(darkVar('--warning-bg')).toBe(uiTokensDark.color.warningBg.toLowerCase())
    expect(darkVar('--warning-border')).toBe(uiTokensDark.color.warningBorder.toLowerCase())
    expect(darkVar('--danger')).toBe(uiTokensDark.color.danger.toLowerCase())
    expect(darkVar('--danger-bg')).toBe(uiTokensDark.color.dangerBg.toLowerCase())
    expect(darkVar('--danger-border')).toBe(uiTokensDark.color.dangerBorder.toLowerCase())
    expect(darkVar('--info')).toBe(uiTokensDark.color.info.toLowerCase())
    expect(darkVar('--info-bg')).toBe(uiTokensDark.color.infoBg.toLowerCase())
    expect(darkVar('--info-border')).toBe(uiTokensDark.color.infoBorder.toLowerCase())
  })

  it('深色侧栏、阴影与 color-scheme 生效', () => {
    expect(darkVar('--rail-bg')).toBe(uiTokensDark.rail.bg.toLowerCase())
    expect(darkVar('--rail-bg-hover')).toBe(uiTokensDark.rail.bgHover.toLowerCase())
    expect(darkVar('--rail-bg-active')).toBe(uiTokensDark.rail.bgActive.toLowerCase())
    expect(darkVar('--rail-text')).toBe(uiTokensDark.rail.text.toLowerCase())
    expect(darkVar('--rail-text-muted')).toBe(uiTokensDark.rail.textMuted.toLowerCase())
    expect(darkVar('--rail-icon')).toBe(uiTokensDark.rail.icon.toLowerCase())
    expect(darkVar('--rail-border')).toBe(uiTokensDark.rail.border.toLowerCase())
    expect(darkVar('--rail-danger')).toBe(uiTokensDark.rail.danger.toLowerCase())
    expect(darkVar('--rail-danger-bg')).toBe(uiTokensDark.rail.dangerBg.toLowerCase())
    expect(darkVar('--shadow-card')).toBe(uiTokensDark.shadow.card.toLowerCase())
    expect(darkVar('--shadow-overlay')).toBe(uiTokensDark.shadow.overlay.toLowerCase())
    expect(darkVar('--shadow-auth')).toBe(uiTokensDark.shadow.auth.toLowerCase())
    expect(darkVar('color-scheme')).toBe('dark')
  })

  it('深色 Ant Design 主题引用 uiTokensDark 并使用 darkAlgorithm', () => {
    expect(workbenchThemeDark.algorithm).toBeDefined()
    expect(workbenchThemeDark.token?.colorPrimary).toBe(uiTokensDark.color.brandHover)
    expect(workbenchThemeDark.token?.colorText).toBe(uiTokensDark.color.textPrimary)
    expect(workbenchThemeDark.token?.colorBgLayout).toBe(uiTokensDark.color.page)
    expect(workbenchThemeDark.token?.colorBgContainer).toBe(uiTokensDark.color.surface)
  })

  it('深色下 Tooltip 文案为白色，实底按钮仍用深墨文字', () => {
    expect(workbenchThemeDark.token?.colorTextLightSolid).toBe('#FFFFFF')
    expect(workbenchThemeDark.components?.Button?.primaryColor).toBe(uiTokensDark.color.textInverse)
    expect(workbenchThemeDark.components?.Button?.dangerColor).toBe(uiTokensDark.color.textInverse)
  })
})

function cssRule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return css.match(new RegExp(`${escaped}\\s*\\{[^}]*\\}`))?.[0] ?? ''
}

describe('凭据卡片悬停反馈', () => {
  it('悬停和按下不产生位移，避免卡片文案抖动', () => {
    expect(cssRule('.credential-card.ant-card')).not.toContain('transform')
    expect(cssRule('.credential-card.ant-card:hover')).not.toContain('transform')
    expect(cssRule('.credential-card.ant-card:hover')).toContain('box-shadow')
    expect(cssRule('.credential-card.ant-card:active')).toBe('')
  })
})
