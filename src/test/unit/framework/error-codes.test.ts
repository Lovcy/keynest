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

  it('包含浏览器桥接错误码', () => {
    for (const code of [
      'E_PROTOCOL_VERSION',
      'E_UNKNOWN_TYPE',
      'E_INVALID_MESSAGE',
      'E_MESSAGE_TOO_LARGE',
      'E_RATE_LIMITED',
      'E_TIMEOUT',
      'E_NOT_FOUND',
      'E_APP_NOT_RUNNING'
    ]) {
      expect(ERROR_CODES).toContain(code)
    }
    expect(ERROR_MESSAGES.E_APP_NOT_RUNNING).toBe('应用未运行，请先打开钥匣')
  })

  it('包含浏览器保存错误码', () => {
    for (const code of ['E_ACCOUNT_EXISTS', 'E_APP_BUSY']) {
      expect(ERROR_CODES).toContain(code)
    }
    expect(ERROR_MESSAGES.E_ACCOUNT_EXISTS).toBe('该站点下已存在相同用户名的账号')
    expect(ERROR_MESSAGES.E_APP_BUSY).toBe('应用正忙，请稍后重试')
  })
})
