const CARD_MIN_WIDTH = 288
const CARD_GAP = 16

/** 首页卡片按最小卡片宽度自动填充列数；内容区撑满时列数随可用宽度增长。 */
export function getCredentialGridColumns(
  contentWidth: number,
  minWidth = CARD_MIN_WIDTH,
  gap = CARD_GAP
): number {
  if (!Number.isFinite(contentWidth) || contentWidth <= 0) return 1
  return Math.max(1, Math.floor((contentWidth + gap) / (minWidth + gap)))
}
