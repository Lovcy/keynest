import { describe, expect, it } from 'vitest'
import {
  hasDuplicateTaxonomyName,
  isValidTaxonomyName,
  normalizeTaxonomyName,
  sanitizeTaxonomyName
} from '@shared/taxonomy'

const items = [
  { id: 'a', name: 'Work' },
  { id: 'b', name: '财务' }
]

describe('分类与标签名称', () => {
  it('使用 NFKC、trim 与小写作为判重键', () => {
    expect(normalizeTaxonomyName('  ＷＯＲＫ  ')).toBe('work')
    expect(normalizeTaxonomyName('  财务 ')).toBe('财务')
  })

  it('保存时保留可读名称但去除首尾空白', () => {
    expect(sanitizeTaxonomyName('  ＷＯＲＫ  ')).toBe('WORK')
  })

  it('拒绝空白与超过 32 字符的名称', () => {
    expect(isValidTaxonomyName('   ')).toBe(false)
    expect(isValidTaxonomyName('a'.repeat(33))).toBe(false)
    expect(isValidTaxonomyName('a'.repeat(32))).toBe(true)
  })

  it('忽略大小写与全角差异判重', () => {
    expect(hasDuplicateTaxonomyName(items, ' work ')).toBe(true)
    expect(hasDuplicateTaxonomyName(items, 'ＷＯＲＫ')).toBe(true)
    expect(hasDuplicateTaxonomyName(items, '新分类')).toBe(false)
  })

  it('重命名时排除自身', () => {
    expect(hasDuplicateTaxonomyName(items, 'work', 'a')).toBe(false)
    expect(hasDuplicateTaxonomyName(items, '财务', 'a')).toBe(true)
  })
})
