import { describe, expect, it } from 'vitest'
import { getCredentialGridColumns } from '../../../renderer/src/lib/grid'

describe('getCredentialGridColumns', () => {
  it('按最小卡片宽度自动填充列数，不封顶', () => {
    expect(getCredentialGridColumns(1200)).toBe(4)
    expect(getCredentialGridColumns(1900)).toBe(6)
    expect(getCredentialGridColumns(900)).toBe(3)
  })

  it('中等宽度降为 2 列', () => {
    expect(getCredentialGridColumns(880)).toBe(2)
    expect(getCredentialGridColumns(600)).toBe(2)
  })

  it('窄窗口或无效宽度降为 1 列', () => {
    expect(getCredentialGridColumns(560)).toBe(1)
    expect(getCredentialGridColumns(0)).toBe(1)
    expect(getCredentialGridColumns(Number.NaN)).toBe(1)
  })
})
