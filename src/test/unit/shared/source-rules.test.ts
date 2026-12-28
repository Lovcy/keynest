import { describe, expect, it } from 'vitest'
import {
  IMPORT_SOURCE_RULES,
  IMPORT_SOURCE_VALUES,
  identifyImportSource,
  importSourceRule,
  normalizeImportHeader,
  parseFavoriteFlag
} from '../../../shared/import/source-rules'

describe('source-rules 规则表自洽性', () => {
  it('每个来源标识唯一', () => {
    const sources = IMPORT_SOURCE_RULES.map((rule) => rule.source)
    expect(new Set(sources).size).toBe(sources.length)
  })

  it('规则表覆盖全部来源取值', () => {
    expect(IMPORT_SOURCE_RULES.map((rule) => rule.source).sort()).toEqual(
      [...IMPORT_SOURCE_VALUES].sort()
    )
  })

  it('每个来源都有来源名称与披露文案', () => {
    for (const rule of IMPORT_SOURCE_RULES) {
      expect(rule.label.length).toBeGreaterThan(0)
      expect(rule.droppedFieldsNote.length).toBeGreaterThan(0)
    }
  })

  it('必填列全部出现在映射表中', () => {
    for (const rule of IMPORT_SOURCE_RULES) {
      const mapped = new Set<string>()
      for (const aliases of Object.values(rule.columns)) {
        for (const alias of aliases ?? []) mapped.add(alias)
      }
      for (const column of rule.requiredColumns) {
        expect(mapped.has(column), `${rule.source} 的必填列 ${column} 未出现在映射中`).toBe(true)
      }
    }
  })

  it('每个来源都有区分性列', () => {
    for (const rule of IMPORT_SOURCE_RULES) {
      expect(rule.signatureColumns.length, `${rule.source} 缺少区分性列`).toBeGreaterThan(0)
    }
  })

  it('url / username / password 三列在每个来源中都有映射', () => {
    for (const rule of IMPORT_SOURCE_RULES) {
      expect(rule.columns.url.length).toBeGreaterThan(0)
      expect(rule.columns.username.length).toBeGreaterThan(0)
      expect(rule.columns.password.length).toBeGreaterThan(0)
    }
  })

  it('未知来源取规则时抛错', () => {
    expect(() => importSourceRule('unknown' as never)).toThrow(/unknown import source/)
  })
})

describe('normalizeImportHeader', () => {
  it('去 BOM、去首尾空白并转小写', () => {
    expect(normalizeImportHeader('﻿ Login Name ')).toBe('login name')
  })

  it('保留内部空格', () => {
    expect(normalizeImportHeader('Web Site')).toBe('web site')
  })
})

describe('identifyImportSource', () => {
  const headerOf = (rule: (typeof IMPORT_SOURCE_RULES)[number]): string[] => [
    ...rule.requiredColumns,
    ...rule.signatureColumns
  ]

  it('每个来源的表头都能识别回自身', () => {
    for (const rule of IMPORT_SOURCE_RULES) {
      const result = identifyImportSource(headerOf(rule))
      expect(result, `${rule.source} 的表头未识别回自身`).toMatchObject({
        source: rule.source,
        ambiguous: false
      })
    }
  })

  it('Chrome 表头不被判为 Firefox', () => {
    const result = identifyImportSource(['name', 'url', 'username', 'password', 'note'])
    expect(result).toMatchObject({ source: 'chrome', ambiguous: false })
  })

  it('Firefox 表头不被判为 Chrome', () => {
    const result = identifyImportSource([
      'url',
      'username',
      'password',
      'httpRealm',
      'formActionOrigin',
      'guid'
    ])
    expect(result).toMatchObject({ source: 'firefox', ambiguous: false })
  })

  it('LastPass 表头不被判为 Firefox', () => {
    const result = identifyImportSource([
      'url',
      'username',
      'password',
      'extra',
      'name',
      'grouping',
      'fav'
    ])
    expect(result).toMatchObject({ source: 'lastpass', ambiguous: false })
  })

  it('完全无关的表头无法识别', () => {
    expect(identifyImportSource(['foo', 'bar'])).toEqual({ source: null, ambiguous: false })
  })

  it('空表头无法识别', () => {
    expect(identifyImportSource([])).toEqual({ source: null, ambiguous: false })
  })

  it('列名大小写与首尾空白不影响识别', () => {
    const result = identifyImportSource([' LOGIN_URI ', 'Login_Username', 'login_password'])
    expect(result).toMatchObject({ source: 'bitwarden', ambiguous: false })
  })

  it('带 BOM 的表头仍能识别', () => {
    const result = identifyImportSource(['﻿name', 'url', 'username', 'password'])
    expect(result).toMatchObject({ source: 'chrome', ambiguous: false })
  })

  it('两个候选的区分性列都缺失时标记为歧义', () => {
    // chrome 与 firefox 的必填列完全相同，若两者区分性列都不存在则无法消歧。
    const result = identifyImportSource(['url', 'username', 'password'])
    expect(result).toMatchObject({ source: null, ambiguous: true })
  })
})

describe('parseFavoriteFlag', () => {
  it('只把 1 与 true 判为真', () => {
    expect(parseFavoriteFlag('1')).toBe(true)
    expect(parseFavoriteFlag('true')).toBe(true)
    expect(parseFavoriteFlag(' TRUE ')).toBe(true)
  })

  it('其余值判为假', () => {
    expect(parseFavoriteFlag('')).toBe(false)
    expect(parseFavoriteFlag('0')).toBe(false)
    expect(parseFavoriteFlag('yes')).toBe(false)
    expect(parseFavoriteFlag('2')).toBe(false)
  })
})
