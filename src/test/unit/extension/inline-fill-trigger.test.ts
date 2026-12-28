// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Result } from '@shared/types/common'
import {
  INLINE_LOCKED_NOTICE,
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
    showEntry(count) {
      state = { kind: 'entry', count }
      calls.push(`entry:${count}`)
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
  expand: () => void
  pick: (candidate: PromptCandidate) => void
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
    expand: () => handlers?.onExpand(),
    pick: (candidate) => handlers?.onPick(candidate),
    dispose
  }
}

function setupPasswordField(): HTMLInputElement {
  const input = document.createElement('input')
  input.type = 'password'
  document.body.append(input)
  return input
}

function focus(element: HTMLElement): void {
  element.dispatchEvent(new Event('focusin', { bubbles: true }))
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

describe('attachInlineFillTrigger', () => {
  it('聚焦密码框才查询匹配', async () => {
    const harness = setup(MATCHES_OK)
    const input = setupPasswordField()

    focus(input)

    await vi.waitFor(() => {
      expect(harness.sendMessage).toHaveBeenCalledTimes(1)
    })
    expect(harness.sendMessage.mock.calls[0]?.[0]).toEqual({
      type: 'KEYNEST_INLINE_MATCHES',
      origin: document.location.origin
    })
    expect(harness.calls).toContain('entry:1')
    harness.dispose()
  })

  it('聚焦普通文本框不查询', () => {
    const harness = setup(MATCHES_OK)
    const input = document.createElement('input')
    input.type = 'text'
    document.body.append(input)

    focus(input)

    expect(harness.sendMessage).not.toHaveBeenCalled()
    expect(harness.calls).not.toContain('entry:1')
    harness.dispose()
  })

  it('同一元素重复聚焦只查询一次', async () => {
    const harness = setup(MATCHES_OK)
    const input = setupPasswordField()

    focus(input)
    await vi.waitFor(() => expect(harness.sendMessage).toHaveBeenCalledTimes(1))
    focus(input)

    expect(harness.sendMessage).toHaveBeenCalledTimes(1)
    harness.dispose()
  })

  it('无匹配时不显示入口', async () => {
    const harness = setup({ ok: true, data: { matches: [] } })
    const input = setupPasswordField()

    focus(input)
    await vi.waitFor(() => expect(harness.sendMessage).toHaveBeenCalledTimes(1))

    expect(harness.calls).not.toContain('entry:1')
    expect(harness.calls.filter((call) => call.startsWith('entry'))).toHaveLength(0)
    harness.dispose()
  })

  it('已锁定时显示解锁引导', async () => {
    const harness = setup({
      ok: false,
      error: { code: 'E_LOCKED', message: 'locked' }
    })
    const input = setupPasswordField()

    focus(input)
    await vi.waitFor(() => expect(harness.calls).toContain(`notice:${INLINE_LOCKED_NOTICE}`))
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

  it('点击候选后请求填充并写入密码框', async () => {
    const harness = setup(MATCHES_OK, {
      ok: true,
      data: {
        credentialName: '示例站点',
        itemName: '主号',
        username: 'alice',
        password: 's3cret'
      }
    })
    const input = setupPasswordField()
    focus(input)
    await vi.waitFor(() => expect(harness.calls).toContain('entry:1'))

    harness.expand()
    expect(harness.calls).toContain('list:1')

    const candidate: PromptCandidate = {
      credentialId: 'c1',
      credentialName: '示例站点',
      itemId: 'i1',
      itemName: '主号',
      username: 'alice'
    }
    harness.pick(candidate)

    await vi.waitFor(() => {
      expect(harness.sendMessage).toHaveBeenCalledTimes(2)
    })
    const fillMessage = harness.sendMessage.mock.calls[1]?.[0] as Record<string, unknown>
    expect(fillMessage['type']).toBe('KEYNEST_INLINE_FILL')
    expect(fillMessage['origin']).toBe(document.location.origin)
    expect(fillMessage['credentialId']).toBe('c1')
    expect(fillMessage['itemId']).toBe('i1')
    // 密码只写入输入框，浮层里不留存。
    expect(input.value).toBe('s3cret')
    harness.dispose()
  })

  it('不提交表单、不点击按钮', async () => {
    const harness = setup(MATCHES_OK)
    const form = document.createElement('form')
    const input = document.createElement('input')
    input.type = 'password'
    form.append(input)
    document.body.append(form)
    const submit = vi.fn()
    form.addEventListener('submit', submit)

    focus(input)
    await vi.waitFor(() => expect(harness.calls).toContain('entry:1'))
    harness.expand()
    harness.pick({
      credentialId: 'c1',
      credentialName: '示例站点',
      itemId: 'i1',
      itemName: '主号',
      username: 'alice'
    })

    await vi.waitFor(() => expect(harness.sendMessage).toHaveBeenCalledTimes(2))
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
