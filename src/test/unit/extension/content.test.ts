// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CONTENT_SCRIPT_LOADED_FLAG,
  registerContentScript,
  type ContentMessageListener,
  type ContentScriptScope,
  type FillReply,
  type LoginFieldsReply
} from '../../../../extension/lib/content-script'

afterEach(() => {
  document.body.innerHTML = ''
})

function createScope(): { scope: ContentScriptScope; listeners: ContentMessageListener[] } {
  const listeners: ContentMessageListener[] = []
  const scope: ContentScriptScope = {
    chrome: {
      runtime: {
        onMessage: {
          addListener: (listener) => {
            listeners.push(listener)
          }
        }
      }
    }
  }
  return { scope, listeners }
}

function mountLoginForm(): void {
  const container = document.createElement('div')
  container.innerHTML = '<form><input type="text" /><input type="password" /></form>'
  document.body.appendChild(container)
}

function send(
  listener: ContentMessageListener,
  message: unknown
): { reply: FillReply | LoginFieldsReply | null; calls: number } {
  const state: { reply: FillReply | LoginFieldsReply | null; calls: number } = {
    reply: null,
    calls: 0
  }
  listener(message, {}, (reply) => {
    state.reply = reply
    state.calls += 1
  })
  return state
}

describe('registerContentScript', () => {
  it('重复注入只注册一次监听', () => {
    const { scope, listeners } = createScope()

    registerContentScript(scope)
    registerContentScript(scope)

    expect(listeners).toHaveLength(1)
    expect(scope[CONTENT_SCRIPT_LOADED_FLAG]).toBe(true)
  })

  it('成功填充并回 ok', () => {
    mountLoginForm()
    const { scope, listeners } = createScope()
    registerContentScript(scope)

    const { reply } = send(listeners[0] as ContentMessageListener, {
      type: 'KEYNEST_FILL',
      username: 'alice',
      password: 's3cret'
    })

    expect(reply).toEqual({ ok: true })
    const [username, password] = Array.from(document.querySelectorAll('input'))
    expect(username.value).toBe('alice')
    expect(password.value).toBe('s3cret')
  })

  it('没有密码框时回 NO_PASSWORD_FIELD', () => {
    const container = document.createElement('div')
    container.innerHTML = '<form><input type="text" /></form>'
    document.body.appendChild(container)

    const { scope, listeners } = createScope()
    registerContentScript(scope)

    const { reply } = send(listeners[0] as ContentMessageListener, {
      type: 'KEYNEST_FILL',
      username: 'alice',
      password: 's3cret'
    })

    expect(reply).toEqual({ ok: false, reason: 'NO_PASSWORD_FIELD' })
  })

  it('密码不是字符串时回 FILL_FAILED', () => {
    mountLoginForm()
    const { scope, listeners } = createScope()
    registerContentScript(scope)

    const { reply } = send(listeners[0] as ContentMessageListener, {
      type: 'KEYNEST_FILL',
      password: 12345
    })

    expect(reply).toEqual({ ok: false, reason: 'FILL_FAILED' })
  })

  it('忽略非 KEYNEST_FILL 消息', () => {
    const { scope, listeners } = createScope()
    registerContentScript(scope)
    const sendResponse = vi.fn()

    listeners[0]?.({ type: 'SOMETHING_ELSE' }, {}, sendResponse)

    expect(sendResponse).not.toHaveBeenCalled()
  })
})

describe('登录字段捕获', () => {
  it('读取登录字段并回 ok', () => {
    const container = document.createElement('div')
    container.innerHTML =
      '<form><input type="text" value="user@example.test" /><input type="password" value="001234" /></form>'
    document.body.appendChild(container)

    const { scope, listeners } = createScope()
    registerContentScript(scope)

    const { reply } = send(listeners[0] as ContentMessageListener, {
      type: 'KEYNEST_READ_LOGIN_FIELDS'
    })

    expect(reply).toEqual({ ok: true, username: 'user@example.test', password: '001234' })
  })

  it('没有密码框时回 ok: false', () => {
    const container = document.createElement('div')
    container.innerHTML = '<form><input type="text" value="u" /></form>'
    document.body.appendChild(container)

    const { scope, listeners } = createScope()
    registerContentScript(scope)

    const { reply } = send(listeners[0] as ContentMessageListener, {
      type: 'KEYNEST_READ_LOGIN_FIELDS'
    })

    expect(reply).toEqual({ ok: false })
  })

  it('捕获不修改页面', () => {
    const container = document.createElement('div')
    container.innerHTML =
      '<form><input type="text" value="u" /><input type="password" value="p" /></form>'
    document.body.appendChild(container)
    const before = container.innerHTML

    const { scope, listeners } = createScope()
    registerContentScript(scope)
    send(listeners[0] as ContentMessageListener, { type: 'KEYNEST_READ_LOGIN_FIELDS' })

    expect(container.innerHTML).toBe(before)
  })

  it('忽略其他消息类型', () => {
    const { scope, listeners } = createScope()
    registerContentScript(scope)
    const sendResponse = vi.fn()

    listeners[0]?.({ type: 'KEYNEST_OTHER' }, {}, sendResponse)

    expect(sendResponse).not.toHaveBeenCalled()
  })
})
