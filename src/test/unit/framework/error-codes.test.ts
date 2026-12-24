import { describe, expect, it } from 'vitest'
import { ERROR_CODES, ERROR_MESSAGES } from '@shared/error-codes'

describe('错误码契约', () => {
  it('错误码唯一', () => {
    expect(new Set(ERROR_CODES).size).toBe(ERROR_CODES.length)
  })

  it('每个错误码都有面向用户的中文文案', () => {
    for (const code of ERROR_CODES) {
      expect(code).toMatch(/^E_[A-Z_]+$/)
      expect(ERROR_MESSAGES[code].trim().length).toBeGreaterThan(0)
    }
  })

  it('文案不包含占位符或敏感字段名', () => {
    for (const code of ERROR_CODES) {
      const message = ERROR_MESSAGES[code]
      expect(message).not.toContain('${')
      expect(message).not.toMatch(/password/i)
      expect(message).not.toMatch(/payload/i)
    }
  })

  it('包含跨进程写入锁错误码', () => {
    expect(ERROR_CODES).toContain('E_FILE_LOCKED')
    expect(ERROR_MESSAGES.E_FILE_LOCKED).toBe('密码库正被其他程序使用，请关闭后重试')
  })
})
