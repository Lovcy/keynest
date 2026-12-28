import { describe, expect, it } from 'vitest'
import { getUrlHost, normalizeOptionalUrl } from '@shared/url'

describe('可选网址规范化', () => {
  it('空值合法且保持空字符串', () => {
    expect(normalizeOptionalUrl('')).toBe('')
    expect(normalizeOptionalUrl('   ')).toBe('')
  })

  it('缺少协议时补全 https', () => {
    expect(normalizeOptionalUrl('example.com/login')).toBe('https://example.com/login')
    expect(normalizeOptionalUrl('intranet:8080/login')).toBe('https://intranet:8080/login')
  })

  it('接受内网 IP、非标准端口与查询参数', () => {
    expect(normalizeOptionalUrl('http://192.168.1.10:8080/login?next=1')).toBe(
      'http://192.168.1.10:8080/login?next=1'
    )
    expect(normalizeOptionalUrl('https://intranet/login')).toBe('https://intranet/login')
  })

  it('拒绝非 HTTP/HTTPS 协议', () => {
    for (const value of [
      'javascript:alert(1)',
      'file:///C:/secret.txt',
      'data:text/html,hello',
      'mailto:test@example.test',
      'ftp://example.com/file'
    ]) {
      expect(normalizeOptionalUrl(value)).toBeNull()
    }
  })

  it('拒绝内嵌登录凭据', () => {
    expect(normalizeOptionalUrl('https://user:password@example.com')).toBeNull()
    expect(normalizeOptionalUrl('user:password@example.com')).toBeNull()
  })

  it('拒绝超长或无法解析的网址', () => {
    expect(normalizeOptionalUrl(`https://example.com/${'a'.repeat(2048)}`)).toBeNull()
    expect(normalizeOptionalUrl('https://')).toBeNull()
    expect(normalizeOptionalUrl('example.com:bad-port')).toBeNull()
  })

  it('摘要只返回 host 与端口', () => {
    expect(getUrlHost('https://Example.com:8443/login?token=1')).toBe('example.com:8443')
    expect(getUrlHost('')).toBe('')
    expect(getUrlHost('javascript:alert(1)')).toBe('')
  })
})
