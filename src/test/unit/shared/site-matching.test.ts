import { describe, expect, it } from 'vitest'
import type { Credential } from '@shared/types/vault'
import {
  isSiteMatch,
  matchCredentials,
  normalizeHostname,
  parseOrigin
} from '@shared/site-matching'

const NOW = '2026-12-24T00:00:00.000Z'
const OLDER = '2026-12-20T00:00:00.000Z'

function credential(overrides: Partial<Credential> = {}): Credential {
  return {
    id: 'c1',
    name: '示例凭据',
    type: 'website',
    url: 'https://example.com',
    typeFields: {},
    imageId: null,
    categoryId: null,
    tagIds: [],
    notes: '',
    favorite: false,
    pinned: false,
    items: [],
    createdAt: NOW,
    updatedAt: NOW,
    lastUsedAt: null,
    ...overrides
  }
}

describe('parseOrigin', () => {
  it('解析合法来源为 scheme、hostname 与有效端口', () => {
    expect(parseOrigin('https://example.com')).toEqual({
      scheme: 'https',
      hostname: 'example.com',
      port: 443
    })
    expect(parseOrigin('http://example.com')).toEqual({
      scheme: 'http',
      hostname: 'example.com',
      port: 80
    })
    expect(parseOrigin('https://example.com:8443')).toEqual({
      scheme: 'https',
      hostname: 'example.com',
      port: 8443
    })
  })

  it('拒绝含路径、查询或片段的来源', () => {
    expect(parseOrigin('https://example.com/login')).toBeNull()
    expect(parseOrigin('https://example.com/login?next=/admin')).toBeNull()
    expect(parseOrigin('https://example.com/#top')).toBeNull()
  })

  it('拒绝非 HTTP 来源', () => {
    expect(parseOrigin('javascript:alert(1)')).toBeNull()
    expect(parseOrigin('file:///etc/passwd')).toBeNull()
    expect(parseOrigin('ftp://example.com')).toBeNull()
  })

  it('拒绝内嵌凭据、空主机名与空字符串', () => {
    expect(parseOrigin('https://user:pass@example.com')).toBeNull()
    expect(parseOrigin('https://')).toBeNull()
    expect(parseOrigin('')).toBeNull()
    expect(parseOrigin('   ')).toBeNull()
  })
})

describe('normalizeHostname', () => {
  it('忽略大小写与末尾点', () => {
    expect(normalizeHostname('Example.COM.')).toBe('example.com')
    expect(normalizeHostname('example.com')).toBe('example.com')
  })

  it('把国际化域名转为 ASCII', () => {
    expect(normalizeHostname('例子.测试')).toBe('xn--fsqu00a.xn--0zwm56d')
    expect(normalizeHostname('例子.测试')).toBe(normalizeHostname('xn--fsqu00a.xn--0zwm56d'))
  })

  it('同形异义字不会被规范化成同一主机', () => {
    const cyrillic = 'exаmple.com'
    expect(normalizeHostname(cyrillic)).not.toBe('example.com')
  })

  it('空主机名返回空字符串', () => {
    expect(normalizeHostname('')).toBe('')
    expect(normalizeHostname('...')).toBe('')
  })
})

describe('isSiteMatch', () => {
  it('scheme、主机与端口完全一致时匹配', () => {
    expect(isSiteMatch('https://example.com/login', 'https://example.com')).toBe(true)
    expect(isSiteMatch('https://example.com', 'https://example.com:443')).toBe(true)
  })

  it('子域不匹配', () => {
    expect(isSiteMatch('https://example.com', 'https://a.example.com')).toBe(false)
    expect(isSiteMatch('https://a.example.com', 'https://example.com')).toBe(false)
  })

  it('后缀与前缀混淆不匹配', () => {
    expect(isSiteMatch('https://example.com', 'https://example.com.evil.test')).toBe(false)
    expect(isSiteMatch('https://example.com', 'https://evil-example.com')).toBe(false)
  })

  it('端口不同不匹配', () => {
    expect(isSiteMatch('https://example.com:8443', 'https://example.com')).toBe(false)
    expect(isSiteMatch('https://example.com', 'https://example.com:8443')).toBe(false)
  })

  it('scheme 不同不匹配', () => {
    expect(isSiteMatch('https://example.com', 'http://example.com')).toBe(false)
    expect(isSiteMatch('http://example.com', 'https://example.com')).toBe(false)
  })

  it('HTTP 站点可匹配同 scheme 的 HTTP 凭据', () => {
    expect(isSiteMatch('http://intranet.local', 'http://intranet.local')).toBe(true)
  })

  it('凭据无网址或非法网址时不匹配', () => {
    expect(isSiteMatch('', 'https://example.com')).toBe(false)
    expect(isSiteMatch('javascript:alert(1)', 'https://example.com')).toBe(false)
  })

  it('来源非法时不匹配', () => {
    expect(isSiteMatch('https://example.com', 'not-a-url')).toBe(false)
  })
})

describe('matchCredentials', () => {
  it('只返回匹配当前来源的凭据', () => {
    const credentials = [
      credential({ id: 'a', url: 'https://example.com' }),
      credential({ id: 'b', url: 'https://other.test' }),
      credential({ id: 'c', url: 'https://example.com/login' })
    ]

    expect(matchCredentials(credentials, 'https://example.com').map((item) => item.id)).toEqual([
      'a',
      'c'
    ])
  })

  it('按最近使用时间倒序、再按名称升序', () => {
    const credentials = [
      credential({ id: 'old', name: '旧', url: 'https://example.com', lastUsedAt: OLDER }),
      credential({ id: 'new', name: '新', url: 'https://example.com', lastUsedAt: NOW }),
      credential({ id: 'never-b', name: 'B', url: 'https://example.com', lastUsedAt: null }),
      credential({ id: 'never-a', name: 'A', url: 'https://example.com', lastUsedAt: null })
    ]

    expect(matchCredentials(credentials, 'https://example.com').map((item) => item.id)).toEqual([
      'new',
      'old',
      'never-a',
      'never-b'
    ])
  })

  it('不修改传入列表', () => {
    const credentials = [
      credential({ id: 'a', name: 'B', url: 'https://example.com' }),
      credential({ id: 'b', name: 'A', url: 'https://example.com' })
    ]
    const snapshot = credentials.map((item) => item.id)

    matchCredentials(credentials, 'https://example.com')

    expect(credentials.map((item) => item.id)).toEqual(snapshot)
  })

  it('来源非法时返回空数组', () => {
    expect(matchCredentials([credential()], 'not-a-url')).toEqual([])
  })
})
