import { describe, expect, it } from 'vitest'
import { canonicalStringify } from '@shared/canonical-json'

describe('canonicalStringify', () => {
  it('递归按键名排序并保持数组顺序', () => {
    expect(canonicalStringify({ b: 1, a: { d: 2, c: [3, { z: 1, y: 2 }] } })).toBe(
      '{"a":{"c":[3,{"y":2,"z":1}],"d":2},"b":1}'
    )
  })

  it('序列化基本类型与转义字符', () => {
    expect(canonicalStringify(null)).toBe('null')
    expect(canonicalStringify(true)).toBe('true')
    expect(canonicalStringify(1.5)).toBe('1.5')
    expect(canonicalStringify('密码\n"x"')).toBe('"密码\\n\\"x\\""')
  })

  it('空对象与空数组', () => {
    expect(canonicalStringify({})).toBe('{}')
    expect(canonicalStringify([])).toBe('[]')
  })

  it('拒绝 undefined、非有限数与不支持的类型', () => {
    expect(() => canonicalStringify(undefined)).toThrow(TypeError)
    expect(() => canonicalStringify({ a: undefined })).toThrow(TypeError)
    expect(() => canonicalStringify(Number.NaN)).toThrow(TypeError)
    expect(() => canonicalStringify(Number.POSITIVE_INFINITY)).toThrow(TypeError)
    expect(() => canonicalStringify(() => undefined)).toThrow(TypeError)
    expect(() => canonicalStringify(Symbol('x'))).toThrow(TypeError)
  })

  it('拒绝非普通对象', () => {
    expect(() => canonicalStringify(new Date())).toThrow(TypeError)
    expect(() => canonicalStringify(Buffer.from('x'))).toThrow(TypeError)
  })
})
