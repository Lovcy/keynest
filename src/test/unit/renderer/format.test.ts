import { describe, expect, it } from 'vitest'
import { formatRelativeTime } from '../../../renderer/src/lib/format'

const NOW = Date.parse('2026-12-22T12:00:00.000Z')

function ago(milliseconds: number): string {
  return new Date(NOW - milliseconds).toISOString()
}

describe('formatRelativeTime', () => {
  it('空值与无效时间显示从未使用', () => {
    expect(formatRelativeTime(null, NOW)).toBe('从未使用')
    expect(formatRelativeTime('', NOW)).toBe('从未使用')
    expect(formatRelativeTime('not-a-date', NOW)).toBe('从未使用')
  })

  it('一分钟内与未来时间显示刚刚', () => {
    expect(formatRelativeTime(ago(0), NOW)).toBe('刚刚')
    expect(formatRelativeTime(ago(59_000), NOW)).toBe('刚刚')
    expect(formatRelativeTime(ago(-60_000), NOW)).toBe('刚刚')
  })

  it('分钟、小时与天的边界', () => {
    expect(formatRelativeTime(ago(60_000), NOW)).toBe('1分钟前')
    expect(formatRelativeTime(ago(59 * 60_000), NOW)).toBe('59分钟前')
    expect(formatRelativeTime(ago(60 * 60_000), NOW)).toBe('1小时前')
    expect(formatRelativeTime(ago(23 * 60 * 60_000), NOW)).toBe('23小时前')
    expect(formatRelativeTime(ago(24 * 60 * 60_000), NOW)).toBe('1天前')
    expect(formatRelativeTime(ago(29 * 24 * 60 * 60_000), NOW)).toBe('29天前')
  })

  it('超过 30 天显示日期', () => {
    expect(formatRelativeTime(ago(30 * 24 * 60 * 60_000), NOW)).toBe('2026-11-22')
    expect(formatRelativeTime('2026-10-01T12:00:00.000Z', NOW)).toBe('2026-10-01')
  })
})
