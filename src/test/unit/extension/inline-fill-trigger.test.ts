// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Result } from '@shared/types/common'
import {
  INLINE_TRIGGER_FLAG,
  attachInlineFillTrigger
} from '../../../../extension/lib/content-script'
import type {
  PromptCandidate,
  PromptController,
  PromptHandlers,
  PromptState
} from '../../../../extension/lib/inline-prompt'

interface ControllerDouble {
  controller: PromptController
  calls: string[]
}

function createControllerDouble(): ControllerDouble {
  const calls: string[] = []
  let state: PromptState = { kind: 'hidden' }

  const controller: PromptController = {
    get state() {
      return state
    },
    anchorTo() {
      calls.push('anchor')
    },
    showList(candidates) {
      state = { kind: 'list', candidates }
      calls.push(`list:${candidates.length}`)
    },
    showNotice(message) {
      state = { kind: 'notice', message }
      calls.push(`notice:${message}`)
    },
    showBusy() {
      state = { kind: 'busy' }
      calls.push('busy')
    },
    hide() {
      state = { kind: 'hidden' }
      calls.push('hide')
    },
    dispose() {
      calls.push('dispose')
    }
  }

  return { controller, calls }
}

interface Harness {
  sendMessage: ReturnType<typeof vi.fn>
  calls: string[]
  pick: (candidate: PromptCandidate) => void
  dismiss: () => void
  dispose: () => void
}

function setup(first: Result<unknown>, second?: Result<unknown>): Harness {
  const sendMessage = vi.fn(async () => first)
  if (second !== undefined) sendMessage.mockResolvedValueOnce(first).mockResolvedValueOnce(second)
  const { controller, calls } = createControllerDouble()
  let handlers: PromptHandlers | null = null

  const dispose = attachInlineFillTrigger({
    doc: document,
    sendMessage,
    createController: (_doc, injected) => {
      handlers = injected
      return controller
    }
  })

  return {
    sendMessage,
    calls,
    pick: (candidate) => handlers?.onPick(candidate),
    dismiss: () => handlers?.onDismiss(),
    dispose
  }
}

interface LoginForm {
  username: HTMLInputElement
  password: HTMLInputElement
}

function setupLoginForm(): LoginForm {
  const form = document.createElement('form')
  const username = document.createElement('input')
  username.type = 'text'
  username.autocomplete = 'username'
  const password = document.createElement('input')
  password.type = 'password'
  form.append(username, password)
  document.body.append(form)
  return { username, password }
}

function setupPasswordField(): HTMLInputElement {
  const { password } = setupLoginForm()
  return password
}

function focus(element: HTMLElement): void {
  element.dispatchEvent(new Event('focusin', { bubbles: true }))
}

function pointerDown(element: HTMLElement): void {
  element.dispatchEvent(new Event('pointerdown', { bubbles: true }))
}

beforeEach(() => {
  document.body.replaceChildren()
  delete (window as unknown as Record<string, unknown>)[INLINE_TRIGGER_FLAG]
})

afterEach(() => {
  document.body.replaceChildren()
  delete (window as unknown as Record<string, unknown>)[INLINE_TRIGGER_FLAG]
})

const MATCHES_OK: Result<unknown> = {
  ok: true,
  data: {
    matches: [
      {
        credentialId: 'c1',
        name: '示例站点',
        type: 'website',
        username: 'alice',
        itemCount: 1,
        items: [{ itemId: 'i1', name: '主号', username: 'alice' }]
      }
    ]
  }
}

const FILL_OK: Result<unknown> = {
  ok: true,
  data: {
    credentialName: '示例站点',
    itemName: '主号',
    username: 'alice',
    password: 's3cret'
  }
}

const CANDIDATE: PromptCandidate = {
  credentialId: 'c1',
  credentialName: '示例站点',
  itemId: 'i1',
  itemName: '主号',
  username: 'alice'
}

describe('attachInlineFillTrigger', () => {
  it('聚焦密码框直接展示候选列表，不再有中间入口', async () => {
    const harness = setup(MATCHES_OK)
    const input = setupPasswordField()

    focus(input)

    await vi.waitFor(() => {
      expect(harness.calls).toContain('list:1')
    })
    expect(harness.sendMessage).toHaveBeenCalledTimes(1)
    expect(harness.sendMessage.mock.calls[0]?.[0]).toEqual({
      type: 'KEYNEST_INLINE_MATCHES',
      origin: document.location.origin
    })
    expect(harness.calls.some((call) => call.startsWith('entry'))).toBe(false)
    harness.dispose()
  })

  it('聚焦账号框同样直接展示候选列表', async () => {
    const harness = setup(MATCHES_OK)
    const { username } = setupLoginForm()

    focus(username)

    await vi.waitFor(() => {
      expect(harness.calls).toContain('list:1')
    })
    expect(harness.sendMessage).toHaveBeenCalledTimes(1)
    harness.dispose()
  })

  it('页面没有密码框时聚焦普通文本框不查询', () => {
    const harness = setup(MATCHES_OK)
    const input = document.createElement('input')
    input.type = 'text'
    document.body.append(input)

    focus(input)

    expect(harness.sendMessage).not.toHaveBeenCalled()
    expect(harness.calls).not.toContain('list:1')
    harness.dispose()
  })

  it('同一元素重复聚焦只查询一次', async () => {
    const harness = setup(MATCHES_OK)
    const input = setupPasswordField()

    focus(input)
    await vi.waitFor(() => expect(harness.calls).toContain('list:1'))
    focus(input)

    expect(harness.sendMessage).toHaveBeenCalledTimes(1)
    harness.dispose()
  })

  it('点击与紧随的聚焦不重复查询', async () => {
    const harness = setup(MATCHES_OK)
    const input = setupPasswordField()

    pointerDown(input)
    focus(input)

    await vi.waitFor(() => expect(harness.calls).toContain('list:1'))
    expect(harness.sendMessage).toHaveBeenCalledTimes(1)
    harness.dispose()
  })

  it('列表收起后再次点击同一字段可重新唤出', async () => {
    const harness = setup(MATCHES_OK, MATCHES_OK)
    const input = setupPasswordField()

    focus(input)
    await vi.waitFor(() => expect(harness.calls).toContain('list:1'))

    harness.dismiss()
    pointerDown(input)

    await vi.waitFor(() => {
      expect(harness.calls.filter((call) => call === 'list:1')).toHaveLength(2)
    })
    expect(harness.sendMessage).toHaveBeenCalledTimes(2)
    harness.dispose()
  })

  it('无匹配时不显示列表', async () => {
    const harness = setup({ ok: true, data: { matches: [] } })
    const input = setupPasswordField()

    focus(input)
    await vi.waitFor(() => expect(harness.sendMessage).toHaveBeenCalledTimes(1))

    expect(harness.calls).not.toContain('list:1')
    harness.dispose()
  })

  it('已锁定时同样静默，不显示列表也不显示解锁提示', async () => {
    const harness = setup({
      ok: false,
      error: { code: 'E_LOCKED', message: 'locked' }
    })
    const input = setupPasswordField()

    focus(input)
    await vi.waitFor(() => expect(harness.sendMessage).toHaveBeenCalledTimes(1))

    expect(harness.calls.filter((call) => call.startsWith('notice'))).toHaveLength(0)
    expect(harness.calls.filter((call) => call.startsWith('list'))).toHaveLength(0)
    harness.dispose()
  })

  it('宿主未运行时静默不显示入口', async () => {
    const harness = setup({
      ok: false,
      error: { code: 'E_APP_NOT_RUNNING', message: 'not running' }
    })
    const input = setupPasswordField()

    focus(input)
    await vi.waitFor(() => expect(harness.sendMessage).toHaveBeenCalledTimes(1))

    expect(harness.calls.filter((call) => call.startsWith('notice'))).toHaveLength(0)
    harness.dispose()
  })

  it('点击候选后请求填充，账号与密码都写入且不提交表单', async () => {
    const harness = setup(MATCHES_OK, FILL_OK)
    const form = document.createElement('form')
    const username = document.createElement('input')
    username.type = 'text'
    username.autocomplete = 'username'
    const password = document.createElement('input')
    password.type = 'password'
    form.append(username, password)
    document.body.append(form)
    const submit = vi.fn()
    form.addEventListener('submit', submit)

    focus(password)
    await vi.waitFor(() => expect(harness.calls).toContain('list:1'))

    harness.pick(CANDIDATE)

    await vi.waitFor(() => {
      expect(harness.sendMessage).toHaveBeenCalledTimes(2)
    })
    const fillMessage = harness.sendMessage.mock.calls[1]?.[0] as Record<string, unknown>
    expect(fillMessage['type']).toBe('KEYNEST_INLINE_FILL')
    expect(fillMessage['origin']).toBe(document.location.origin)
    expect(fillMessage['credentialId']).toBe('c1')
    expect(fillMessage['itemId']).toBe('i1')
    // 密码只写入输入框，浮层里不留存。
    expect(password.value).toBe('s3cret')
    expect(username.value).toBe('alice')
    expect(submit).not.toHaveBeenCalled()
    harness.dispose()
  })

  it('重复挂载只生效一次', async () => {
    const first = setup(MATCHES_OK)
    const second = setup(MATCHES_OK)

    const input = setupPasswordField()
    focus(input)

    await vi.waitFor(() => expect(first.sendMessage).toHaveBeenCalledTimes(1))
    // 第二次挂载因 flag 直接返回空操作，不再发起查询。
    expect(second.sendMessage).not.toHaveBeenCalled()
    first.dispose()
  })
})
