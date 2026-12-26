import type { ThemeConfig } from 'antd'

/**
 * Warm Minimalism 设计 Token。
 * 这是渲染层唯一颜色/字体/圆角来源；global.css 的 :root 与本文件保持镜像。
 */
export const uiTokens = {
  color: {
    page: '#F7F5F0',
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

export const workbenchTheme: ThemeConfig = {
  token: {
    colorPrimary: uiTokens.color.brandHover,
    colorPrimaryHover: uiTokens.color.brandActive,
    colorPrimaryActive: uiTokens.color.brandPressed,
    colorInfo: uiTokens.color.brandHover,
    colorLink: uiTokens.color.brandHover,
    colorLinkHover: uiTokens.color.brandActive,
    colorSuccess: uiTokens.color.success,
    // 状态底色与边框显式取设计 Token：antd 默认由 colorSuccess 推导，
    // 会得到 #afbab2 这类灰绿，而不是设计系统里的淡绿。
    colorSuccessBg: uiTokens.color.successBg,
    colorSuccessBorder: uiTokens.color.successBorder,
    colorWarning: uiTokens.color.warning,
    colorWarningBg: uiTokens.color.warningBg,
    colorWarningBorder: uiTokens.color.warningBorder,
    colorError: uiTokens.color.danger,
    colorErrorBg: uiTokens.color.dangerBg,
    colorErrorBorder: uiTokens.color.dangerBorder,
    colorBgLayout: uiTokens.color.page,
    colorBgContainer: uiTokens.color.surface,
    colorBgElevated: uiTokens.color.surface,
    colorBorder: uiTokens.color.line,
    colorBorderSecondary: uiTokens.color.lineSoft,
    colorText: uiTokens.color.textPrimary,
    colorTextSecondary: uiTokens.color.textSecondary,
    colorTextTertiary: uiTokens.color.textTertiary,
    colorTextPlaceholder: uiTokens.color.textPlaceholder,
    borderRadius: uiTokens.radius.sm,
    borderRadiusLG: uiTokens.radius.xl,
    controlHeight: 36,
    fontSize: 14,
    fontFamily: uiTokens.fontFamily,
    boxShadowSecondary: uiTokens.shadow.overlay
  },
  components: {
    Button: { primaryShadow: 'none', defaultShadow: 'none' },
    Card: { headerFontSize: 15 },
    Tag: {
      defaultBg: uiTokens.color.brandTint,
      defaultColor: uiTokens.color.brandActive
    },
    Input: {
      activeBorderColor: uiTokens.color.brandHover,
      hoverBorderColor: uiTokens.color.brandBorder,
      activeShadow: '0 0 0 3px rgb(149 101 45 / 15%)'
    },
    Select: {
      optionSelectedBg: uiTokens.color.brandSoft
    },
    Tabs: {
      inkBarColor: uiTokens.color.brandHover,
      itemSelectedColor: uiTokens.color.brandHover,
      itemHoverColor: uiTokens.color.brandActive
    },
    Modal: {
      titleFontSize: 16
    }
  }
}
