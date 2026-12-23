import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { uiTokens, workbenchTheme } from '../../../renderer/src/theme/tokens'

const css = readFileSync(resolve(process.cwd(), 'src/renderer/src/styles/global.css'), 'utf8')

function cssVar(name: string): string {
  const match = css.match(new RegExp(`(?:^|\\s)${name}:\\s*([^;]+);`))
  if (!match?.[1]) throw new Error(`missing css variable ${name}`)
  return match[1].trim().toLowerCase()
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
