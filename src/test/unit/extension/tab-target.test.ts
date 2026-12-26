import { describe, expect, it } from 'vitest'
import { originOf, pickTargetTab } from '../../../../extension/lib/tab-target'

describe('pickTargetTab', () => {
  it('优先活动的 http(s) 标签页', () => {
    const tab = pickTargetTab([
      { id: 1, url: 'https://a.example.com', active: false },
      { id: 2, url: 'https://b.example.com', active: true }
    ])

    expect(tab?.id).toBe(2)
  })

  it('没有活动标签页时取第一个 http(s)', () => {
    const tab = pickTargetTab([
      { id: 1, url: 'https://a.example.com', active: false },
      { id: 2, url: 'https://b.example.com', active: false }
    ])

    expect(tab?.id).toBe(1)
  })

  it('跳过扩展自身页面与非 http(s) 页面', () => {
    const tab = pickTargetTab([
      {
        id: 9,
        url: 'chrome-extension://mielldfebdgoddhhejpplibmmkooaink/popup.html',
        active: true
      },
      { id: 1, url: 'chrome://settings', active: false },
      { id: 3, url: 'http://127.0.0.1:8080/login', active: false }
    ])

    expect(tab?.id).toBe(3)
  })

  it('没有 http(s) 标签页时返回 null', () => {
    expect(pickTargetTab([{ id: 1, url: 'chrome://newtab' }])).toBeNull()
    expect(pickTargetTab([])).toBeNull()
  })
})

describe('originOf', () => {
  it('返回 scheme + host + port', () => {
    expect(originOf('https://example.com/login?x=1')).toBe('https://example.com')
    expect(originOf('http://127.0.0.1:5273/')).toBe('http://127.0.0.1:5273')
  })

  it('非 http(s) 或缺失时返回 null', () => {
    expect(originOf('chrome://settings')).toBeNull()
    expect(originOf('file:///tmp/a.html')).toBeNull()
    expect(originOf(undefined)).toBeNull()
  })
})
