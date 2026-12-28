import { describe, expect, it } from 'vitest'
import { contrastRatio } from '../../../renderer/src/theme/contrast'
import { uiTokensDark } from '../../../renderer/src/theme/tokens'

const MIN_AA = 4.5
const { color, rail } = uiTokensDark

describe('对比度计算', () => {
  it('黑底白字为 21:1，同色为 1:1', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrastRatio('#7a756c', '#7a756c')).toBeCloseTo(1, 5)
  })

  it('参数顺序不影响结果', () => {
    expect(contrastRatio(color.textPrimary, color.page)).toBeCloseTo(
      contrastRatio(color.page, color.textPrimary),
      10
    )
  })

  it('拒绝不支持的颜色格式', () => {
    expect(() => contrastRatio('rgb(0, 0, 0)', '#ffffff')).toThrow()
  })
})

describe('深色主题 WCAG AA 对比度', () => {
  const pairs: Array<[string, string, string]> = [
    ['正文 on 页面', color.textPrimary, color.page],
    ['正文 on 卡片', color.textPrimary, color.surface],
    ['正文 on 弱化卡片', color.textPrimary, color.surfaceMuted],
    ['次要文字 on 页面', color.textSecondary, color.page],
    ['次要文字 on 卡片', color.textSecondary, color.surface],
    ['三段文字 on 页面', color.textTertiary, color.page],
    ['占位文字 on 页面', color.textPlaceholder, color.page],
    ['占位文字 on 卡片', color.textPlaceholder, color.surface],
    ['品牌色 on 页面', color.brand, color.page],
    ['品牌色 on 卡片', color.brand, color.surface],
    ['品牌深阶 on 品牌底', color.brandActive, color.brandSoft],
    ['反色文字 on 品牌主色', color.textInverse, color.brandHover],
    ['反色文字 on 品牌色', color.textInverse, color.brand],
    ['成功 on 成功底', color.success, color.successBg],
    ['成功 on 页面', color.success, color.page],
    ['警告 on 警告底', color.warning, color.warningBg],
    ['错误 on 错误底', color.danger, color.dangerBg],
    ['信息 on 信息底', color.info, color.infoBg],
    ['侧栏文字 on 侧栏底', rail.text, rail.bg],
    ['侧栏弱文字 on 侧栏底', rail.textMuted, rail.bg],
    ['侧栏图标 on 侧栏底', rail.icon, rail.bg],
    ['侧栏危险 on 危险底', rail.danger, rail.dangerBg]
  ]

  it.each(pairs)('%s 对比度 ≥ 4.5:1', (_label, foreground, background) => {
    expect(contrastRatio(foreground, background)).toBeGreaterThanOrEqual(MIN_AA)
  })
})
