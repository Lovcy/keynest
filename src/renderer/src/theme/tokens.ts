import { theme as antdTheme } from 'antd'
import type { ThemeConfig } from 'antd'
import { THEME_BACKGROUND_COLORS } from '@shared/constants'
import type { ResolvedTheme, ThemeMode } from '@shared/types/settings'

/**
 * Warm Minimalism 设计 Token。
 * 这是渲染层唯一颜色/字体/圆角来源；global.css 的 :root 与本文件保持镜像。
 */
export const uiTokens = {
  color: {
    page: THEME_BACKGROUND_COLORS.light,
    surface: '#FFFFFF',
    surfaceMuted: '#FBFAF7',
    line: '#E7E3DC',
    lineSoft: '#F0ECE4',
    brand: '#B98743',
    brandHover: '#95652D',
    brandActive: '#7E5424',
    brandPressed: '#6E4A20',
    brandSoft: '#EAE4D8',
    brandTint: '#F5EFE5',
    brandBorder: '#E2D3BC',
    textPrimary: '#342F28',
    textSecondary: '#6B665E',
    textTertiary: '#8C877E',
    textPlaceholder: '#7A756C',
    textInverse: '#FFFFFF',
    success: '#3F7A5A',
    successBg: '#EDF5F0',
    successBorder: '#CFE3D7',
    warning: '#96631A',
    warningBg: '#FBF3E4',
    warningBorder: '#EAD8B6',
    danger: '#A5372C',
    dangerBg: '#FBEDEA',
    dangerBorder: '#F0CFC9',
    info: '#6B665E',
    infoBg: '#F3F1EC',
    infoBorder: '#E4DFD5'
  },
  rail: {
    bg: '#F1EEE7',
    bgHover: '#E9E4D9',
    bgActive: '#EAE4D8',
    text: '#3A3630',
    textMuted: '#6B665E',
    icon: '#95652D',
    border: '#E3DED3',
    danger: '#8F3A30',
    dangerBg: '#F2E0DB'
  },
  fontFamily:
    "'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', 'PingFang SC', system-ui, -apple-system, sans-serif",
  monoFamily: "'Cascadia Mono', Consolas, 'SFMono-Regular', ui-monospace, monospace",
  radius: {
    xs: 6,
    sm: 8,
    md: 10,
    lg: 12,
    xl: 14
  },
  shadow: {
    card: '0 8px 24px rgb(52 47 40 / 6%)',
    overlay: '0 16px 40px rgb(52 47 40 / 10%)',
    auth: '0 18px 50px rgb(52 47 40 / 8%)'
  }
} as const

/**
 * 深色主题 Token：同构于 uiTokens。
 * 暖炭底 + 提亮香槟金；`textInverse` 语义翻转，指品牌底上的深墨文字。
 * 所有文字与语义色对比度 ≥ 4.5:1，由 dark-contrast 测试固化。
 */
export const uiTokensDark = {
  color: {
    page: THEME_BACKGROUND_COLORS.dark,
    surface: '#201C17',
    surfaceMuted: '#1C1914',
    line: '#3A342B',
    lineSoft: '#2C2821',
    brand: '#C9A46A',
    brandHover: '#D8B67E',
    brandActive: '#E4C592',
    brandPressed: '#F2DDB6',
    brandSoft: '#3A3024',
    brandTint: '#2A241C',
    brandBorder: '#4A3E2C',
    textPrimary: '#F2EDE4',
    textSecondary: '#C6BFB3',
    textTertiary: '#9C9488',
    textPlaceholder: '#8E877B',
    textInverse: '#1F1A13',
    success: '#7FB894',
    successBg: '#1E2E24',
    successBorder: '#2F4736',
    warning: '#D9A45B',
    warningBg: '#33271A',
    warningBorder: '#4C3A23',
    danger: '#E29A8E',
    dangerBg: '#33211E',
    dangerBorder: '#54322C',
    info: '#C6BFB3',
    infoBg: '#26221C',
    infoBorder: '#3A342B'
  },
  rail: {
    bg: '#14110D',
    bgHover: '#221E18',
    bgActive: '#2A241B',
    text: '#EDE7DD',
    textMuted: '#B3AB9E',
    icon: '#D2AE74',
    border: '#2E2921',
    danger: '#E29A8E',
    dangerBg: '#33211E'
  },
  fontFamily: uiTokens.fontFamily,
  monoFamily: uiTokens.monoFamily,
  radius: uiTokens.radius,
  shadow: {
    card: '0 8px 24px rgb(0 0 0 / 40%)',
    overlay: '0 16px 40px rgb(0 0 0 / 50%)',
    auth: '0 18px 50px rgb(0 0 0 / 45%)'
  }
} as const

export type { ResolvedTheme, ThemeMode }
export type UiTokens = typeof uiTokens | typeof uiTokensDark

export function resolveUiTokens(resolved: ResolvedTheme): UiTokens {
  return resolved === 'dark' ? uiTokensDark : uiTokens
}

const sharedComponents = {
  Button: { primaryShadow: 'none', defaultShadow: 'none' },
  Card: { headerFontSize: 15 },
  Modal: { titleFontSize: 16 }
}

function buildWorkbenchTheme(tokens: UiTokens): ThemeConfig {
  return {
    token: {
      colorPrimary: tokens.color.brandHover,
      colorPrimaryHover: tokens.color.brandActive,
      colorPrimaryActive: tokens.color.brandPressed,
      colorInfo: tokens.color.brandHover,
      colorLink: tokens.color.brandHover,
      colorLinkHover: tokens.color.brandActive,
      colorSuccess: tokens.color.success,
      // 状态底色与边框显式取设计 Token：antd 默认由 colorSuccess 推导，
      // 会得到 #afbab2 这类灰绿，而不是设计系统里的淡绿。
      colorSuccessBg: tokens.color.successBg,
      colorSuccessBorder: tokens.color.successBorder,
      colorWarning: tokens.color.warning,
      colorWarningBg: tokens.color.warningBg,
      colorWarningBorder: tokens.color.warningBorder,
      colorError: tokens.color.danger,
      colorErrorBg: tokens.color.dangerBg,
      colorErrorBorder: tokens.color.dangerBorder,
      colorInfoBg: tokens.color.infoBg,
      colorInfoBorder: tokens.color.infoBorder,
      colorBgLayout: tokens.color.page,
      colorBgContainer: tokens.color.surface,
      colorBgElevated: tokens.color.surface,
      colorBorder: tokens.color.line,
      colorBorderSecondary: tokens.color.lineSoft,
      colorText: tokens.color.textPrimary,
      colorTextSecondary: tokens.color.textSecondary,
      colorTextTertiary: tokens.color.textTertiary,
      colorTextPlaceholder: tokens.color.textPlaceholder,
      borderRadius: tokens.radius.sm,
      borderRadiusLG: tokens.radius.xl,
      controlHeight: 36,
      fontSize: 14,
      fontFamily: tokens.fontFamily,
      boxShadowSecondary: tokens.shadow.overlay
    },
    components: {
      ...sharedComponents,
      Tag: {
        defaultBg: tokens.color.brandTint,
        defaultColor: tokens.color.brandActive
      },
      Input: {
        activeBorderColor: tokens.color.brandHover,
        hoverBorderColor: tokens.color.brandBorder,
        activeShadow:
          tokens === uiTokens
            ? '0 0 0 3px rgb(149 101 45 / 15%)'
            : '0 0 0 3px rgb(216 182 126 / 15%)'
      },
      Select: {
        optionSelectedBg: tokens.color.brandSoft
      },
      Tabs: {
        inkBarColor: tokens.color.brandHover,
        itemSelectedColor: tokens.color.brandHover,
        itemHoverColor: tokens.color.brandActive
      }
    }
  }
}

export const workbenchTheme: ThemeConfig = buildWorkbenchTheme(uiTokens)

const darkBaseTheme = buildWorkbenchTheme(uiTokensDark)

export const workbenchThemeDark: ThemeConfig = {
  ...darkBaseTheme,
  algorithm: [antdTheme.darkAlgorithm],
  token: {
    ...darkBaseTheme.token,
    // Tooltip 等组件用该 token 作为深色底上的文字色，固定白色保证可读。
    colorTextLightSolid: '#FFFFFF'
  },
  components: {
    ...darkBaseTheme.components,
    // 金色/浅红实底按钮改用深墨文字，避免白字压浅底导致对比度不足。
    Button: {
      ...darkBaseTheme.components?.Button,
      primaryColor: uiTokensDark.color.textInverse,
      dangerColor: uiTokensDark.color.textInverse
    }
  }
}

export function resolveWorkbenchTheme(resolved: ResolvedTheme): ThemeConfig {
  return resolved === 'dark' ? workbenchThemeDark : workbenchTheme
}
