import { describe, expect, it } from 'vitest'
import { clipboardCopyInputSchema, openUrlInputSchema } from '@shared/schemas/actions'

describe('剪贴板复制入参', () => {
  it('接受全部复制类型', () => {
    for (const kind of ['username', 'password', 'card-number', 'pin'] as const) {
      expect(clipboardCopyInputSchema.safeParse({ value: 'x', kind }).success).toBe(true)
    }
  })

  it('拒绝空值、超长值与未知类型', () => {
    expect(clipboardCopyInputSchema.safeParse({ value: '', kind: 'password' }).success).toBe(false)
    expect(clipboardCopyInputSchema.safeParse({ value: 'x', kind: 'notes' }).success).toBe(false)
    expect(
      clipboardCopyInputSchema.safeParse({ value: 'x'.repeat(8193), kind: 'password' }).success
    ).toBe(false)
    expect(
      clipboardCopyInputSchema.safeParse({ value: 'x'.repeat(8192), kind: 'password' }).success
    ).toBe(true)
  })
})

describe('打开网站入参', () => {
  it('接受非空网址并拒绝空值与超长值', () => {
    expect(openUrlInputSchema.safeParse({ url: 'https://example.test' }).success).toBe(true)
    expect(openUrlInputSchema.safeParse({ url: '' }).success).toBe(false)
    expect(
      openUrlInputSchema.safeParse({ url: `https://example.test/${'a'.repeat(2030)}` }).success
    ).toBe(false)
  })
})
