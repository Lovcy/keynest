const CARD_MIN_WIDTH = 288
const CARD_GAP = 16
const MAX_COLUMNS = 3

/** 首页卡片最多 3 列；宽度不足时按最小卡片宽度自然降列。 */
export function getCredentialGridColumns(
  contentWidth: number,
  minWidth = CARD_MIN_WIDTH,
  gap = CARD_GAP
): number {
  if (!Number.isFinite(contentWidth) || contentWidth <= 0) return 1
  return Math.min(MAX_COLUMNS, Math.max(1, Math.floor((contentWidth + gap) / (minWidth + gap))))
}
