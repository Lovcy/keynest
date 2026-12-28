import { describe, expect, it } from 'vitest'
import { sanitizeLogEvent, sanitizeStack } from '../../../main/services/logger'

const FIXED_TIME = Date.UTC(2026, 11, 19, 8, 0, 0)

describe('日志脱敏', () => {
  it('保留白名单字段并丢弃未知与敏感字段', () => {
    const event = sanitizeLogEvent(
      {
        event: 'app.started',
        level: 'info',
        code: 'E_NONE',
        result: 'ok',
        version: '0.2.0',
        platform: 'win32',
        counts: { items: 500, accounts: 1000 },
        username: 'alice',
        url: 'https://example.test/login',
        password: 'hunter2'
      },
      () => FIXED_TIME
    )

    expect(event).toEqual({
      time: '2026-12-19T08:00:00.000Z',
      level: 'info',
      event: 'app.started',
      code: 'E_NONE',
      result: 'ok',
      version: '0.2.0',
      platform: 'win32',
      counts: { items: 500, accounts: 1000 }
    })
    expect(JSON.stringify(event)).not.toContain('hunter2')
    expect(JSON.stringify(event)).not.toContain('alice')
    expect(JSON.stringify(event)).not.toContain('example.test')
  })

  it('嵌套计数丢弃敏感键与非法值', () => {
    const event = sanitizeLogEvent(
      {
        event: 'save.finished',
        counts: {
          items: 3,
          password: 2,
          masterToken: 1,
          credentialCount: 5,
          invalid: '7',
          negative: -1,
          ratio: 1.5
        }
      },
      () => FIXED_TIME
    )

    expect(event?.counts).toEqual({ items: 3 })
  })

  it('非法事件名或非对象输入返回 null', () => {
    expect(sanitizeLogEvent(null)).toBeNull()
    expect(sanitizeLogEvent('app.started')).toBeNull()
    expect(sanitizeLogEvent({ event: '' })).toBeNull()
    expect(sanitizeLogEvent({ event: 'contains space' })).toBeNull()
    expect(sanitizeLogEvent({ event: 'x'.repeat(65) })).toBeNull()
  })

  it('异常只保留类型、错误码与堆栈帧', () => {
    const error = Object.assign(new Error('password=hunter2'), { code: 'E_SAVE_FAILED' })
    error.stack = [
      'Error: password=hunter2',
      '    at save (/app/out/main/index.js:10:2)',
      '    at run (/app/out/main/index.js:20:3)'
    ].join('\n')

    const event = sanitizeLogEvent(
      { event: 'vault.save.failed', level: 'error', error },
      () => FIXED_TIME
    )

    expect(event?.error).toEqual({
      name: 'Error',
      code: 'E_SAVE_FAILED',
      stack: '    at save (/app/out/main/index.js:10:2)\n    at run (/app/out/main/index.js:20:3)'
    })
    expect(JSON.stringify(event)).not.toContain('hunter2')
  })

  it('序列化异常丢弃 message 与业务参数', () => {
    const event = sanitizeLogEvent(
      {
        event: 'ipc.failed',
        level: 'error',
        error: {
          name: 'VaultError',
          code: 'E_LOCKED',
          message: 'password=hunter2',
          stack: [
            'VaultError: password=hunter2',
            '    at handler (/app/out/main/index.js:1:1)'
          ].join('\n'),
          payload: { password: 'hunter2' }
        }
      },
      () => FIXED_TIME
    )

    expect(event?.error).toEqual({
      name: 'VaultError',
      code: 'E_LOCKED',
      stack: '    at handler (/app/out/main/index.js:1:1)'
    })
    expect(JSON.stringify(event)).not.toContain('hunter2')
  })

  it('堆栈只保留调用帧并限制数量', () => {
    const stack = [
      'Error: secret',
      ...Array.from({ length: 30 }, (_, index) => `    at frame${index} (file:${index})`)
    ].join('\n')
    const sanitized = sanitizeStack(stack)

    expect(sanitized?.split('\n')).toHaveLength(20)
    expect(sanitized).not.toContain('Error: secret')
    expect(sanitized?.startsWith('    at frame0')).toBe(true)
  })

  it('非法错误码被丢弃', () => {
    const event = sanitizeLogEvent(
      {
        event: 'app.error',
        code: 'bad code with secret',
        error: { name: 'Error', code: 'bad code' }
      },
      () => FIXED_TIME
    )

    expect(event?.code).toBeUndefined()
    expect(event?.error).toEqual({ name: 'Error' })
  })
})
