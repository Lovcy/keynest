// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ERROR_MESSAGES } from '@shared/error-codes'
import type { Result } from '@shared/types/common'
import type { BridgeMatch, BridgeRequestType, FillDataResult } from '@shared/types/bridge'
import type { BridgeClient } from '../../../../extension/lib/bridge-client'
import { startPopup } from '../../../../extension/lib/popup-controller'
import type { FillOutcome, PopupTarget } from '../../../../extension/lib/popup-controller'
import { SAVE_FIELD_ERRORS } from '../../../../extension/lib/save-validation'

const TARGET: PopupTarget = { tabId: 7, origin: 'https://example.com' }
const MATCH: BridgeMatch = {
  credentialId: 'c1',
  name: '示例站点',
  type: 'website',
  username: 'alice',
  itemCount: 1,
  items: [{ itemId: 'i1', name: '账号项 1', username: 'alice' }]
}
const FILL_DATA: FillDataResult = {
  credentialName: '示例站点',
  itemName: '账号项 1',
  username: 'alice',
  password: 's3cret'
}

interface RecordingClient extends BridgeClient {
  calls: { type: BridgeRequestType; payload: unknown }[]
}

function recordingClient(
  handler: (type: BridgeRequestType, payload: unknown) => Result<unknown>
): RecordingClient {
  const calls: { type: BridgeRequestType; payload: unknown }[] = []
  return {
    calls,
    request: async <T>(type: BridgeRequestType, payload?: unknown): Promise<Result<T>> => {
      calls.push({ type, payload })
      return handler(type, payload) as Result<T>
    },
    dispose: () => undefined
  }
}

function submitForm(root: HTMLElement): void {
  const form = root.querySelector('form')
  if (form === null) throw new Error('找不到保存表单')
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
}

function setupRoot(): HTMLElement {
  const root = document.createElement('div')
  document.body.appendChild(root)
  return root
}

function click(root: HTMLElement, testId: string): void {
  const node = root.querySelector(`[data-testid="${testId}"]`)
  if (node === null) throw new Error(`找不到 ${testId}`)
  ;(node as HTMLElement).click()
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('startPopup', () => {
  it('非 http 页面不查询凭据', async () => {
    const root = setupRoot()
    const client = recordingClient(() => ({ ok: true, data: { matches: [MATCH] } }))

    startPopup({
      root,
      client,
      resolveTarget: async () => null,
      injectAndFill: async () => ({ ok: true }),
      captureLoginFields: async () => null
    })

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="unsupported"]')).not.toBeNull()
    })
    expect(client.calls).toEqual([])
  })

  it('桥接返回错误时显示固定文案', async () => {
    const root = setupRoot()
    const client = recordingClient(() => ({
      ok: false,
      error: { code: 'E_LOCKED', message: ERROR_MESSAGES.E_LOCKED }
    }))

    startPopup({
      root,
      client,
      resolveTarget: async () => TARGET,
      injectAndFill: async () => ({ ok: true }),
      captureLoginFields: async () => null
    })

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="error"]')).not.toBeNull()
    })
    expect(root.querySelector('[data-testid="error"]')?.textContent).toBe(ERROR_MESSAGES.E_LOCKED)
  })

  it('确认前只请求 GET_MATCHES', async () => {
    const root = setupRoot()
    const client = recordingClient(() => ({ ok: true, data: { matches: [MATCH] } }))
    const view = startPopup({
      root,
      client,
      resolveTarget: async () => TARGET,
      injectAndFill: async () => ({ ok: true }),
      captureLoginFields: async () => null
    })

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="match-button"]')).not.toBeNull()
    })
    expect(client.calls.map((call) => call.type)).toEqual(['GET_MATCHES'])

    click(root, 'match-button')

    expect(client.calls.map((call) => call.type)).toEqual(['GET_MATCHES'])
    expect(view.selectedMatch?.credentialId).toBe('c1')
  })

  it('确认后才请求 GET_FILL_DATA 并填充', async () => {
    const root = setupRoot()
    const client = recordingClient((type) =>
      type === 'GET_MATCHES'
        ? { ok: true, data: { matches: [MATCH] } }
        : { ok: true, data: FILL_DATA }
    )
    const injectAndFill = vi.fn(async (): Promise<FillOutcome> => ({ ok: true }))

    startPopup({
      root,
      client,
      resolveTarget: async () => TARGET,
      injectAndFill,
      captureLoginFields: async () => null
    })

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="match-button"]')).not.toBeNull()
    })

    click(root, 'match-button')
    click(root, 'confirm-button')

    await vi.waitFor(() => {
      expect(injectAndFill).toHaveBeenCalledTimes(1)
    })
    expect(client.calls.map((call) => call.type)).toEqual(['GET_MATCHES', 'GET_FILL_DATA'])
    // GET_FILL_DATA 必须携带 origin，主进程据此复核站点。
    expect(client.calls[1]?.payload).toEqual({ credentialId: 'c1', origin: TARGET.origin })
    expect(injectAndFill).toHaveBeenCalledWith(TARGET, FILL_DATA)
    expect(root.querySelector('[data-testid="result-success"]')).not.toBeNull()
  })

  it('找不到密码框时显示失败提示', async () => {
    const root = setupRoot()
    const client = recordingClient((type) =>
      type === 'GET_MATCHES'
        ? { ok: true, data: { matches: [MATCH] } }
        : { ok: true, data: FILL_DATA }
    )

    startPopup({
      root,
      client,
      resolveTarget: async () => TARGET,
      injectAndFill: async () => ({ ok: false, reason: 'NO_PASSWORD_FIELD' }),
      captureLoginFields: async () => null
    })

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="match-button"]')).not.toBeNull()
    })

    click(root, 'match-button')
    click(root, 'confirm-button')

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="result-failure"]')).not.toBeNull()
    })
    expect(root.querySelector('[data-testid="result-failure"]')?.textContent).toBe(
      '当前页面找不到密码输入框'
    )
  })
})

describe('保存到钥匣', () => {
  function saveClient(handler: (type: BridgeRequestType, payload: unknown) => Result<unknown>) {
    return recordingClient((type, payload) => {
      if (type === 'GET_MATCHES') return { ok: true, data: { matches: [MATCH] } }
      return handler(type, payload)
    })
  }

  it('点击保存入口时捕获登录字段并请求标签列表', async () => {
    const root = setupRoot()
    const client = saveClient(() => ({ ok: true, data: { tags: [{ id: 't1', name: '工作' }] } }))
    const captureLoginFields = vi.fn(async () => ({
      username: 'alice',
      password: 's3cret'
    }))

    startPopup({
      root,
      client,
      resolveTarget: async () => TARGET,
      injectAndFill: async () => ({ ok: true }),
      captureLoginFields
    })

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="open-save-form"]')).not.toBeNull()
    })
    click(root, 'open-save-form')

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="save-form"]')).not.toBeNull()
    })

    expect(captureLoginFields).toHaveBeenCalledWith(TARGET)
    expect(client.calls.map((call) => call.type)).toEqual(['GET_MATCHES', 'GET_TAGS'])

    expect((root.querySelector('[data-testid="save-username"]') as HTMLInputElement).value).toBe(
      'alice'
    )
    expect((root.querySelector('[data-testid="save-password"]') as HTMLInputElement).value).toBe(
      's3cret'
    )
    expect((root.querySelector('[data-testid="save-url"]') as HTMLInputElement).value).toBe(
      'https://example.com'
    )
  })

  it('页面没有登录表单时表单留空且仍打开', async () => {
    const root = setupRoot()
    const client = saveClient(() => ({ ok: true, data: { tags: [] } }))

    startPopup({
      root,
      client,
      resolveTarget: async () => TARGET,
      injectAndFill: async () => ({ ok: true }),
      captureLoginFields: async () => null
    })

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="open-save-form"]')).not.toBeNull()
    })
    click(root, 'open-save-form')

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="save-form"]')).not.toBeNull()
    })
    expect((root.querySelector('[data-testid="save-username"]') as HTMLInputElement).value).toBe('')
  })

  it('提交后请求 SAVE_CREDENTIAL 并显示成功', async () => {
    const root = setupRoot()
    const client = saveClient((type) => {
      if (type === 'GET_TAGS') return { ok: true, data: { tags: [] } }
      if (type === 'SAVE_CREDENTIAL') {
        return { ok: true, data: { outcome: 'created', credentialId: 'c9' } }
      }
      return { ok: false, error: { code: 'E_INTERNAL', message: '' } }
    })

    startPopup({
      root,
      client,
      resolveTarget: async () => TARGET,
      injectAndFill: async () => ({ ok: true }),
      captureLoginFields: async () => null
    })

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="open-save-form"]')).not.toBeNull()
    })
    click(root, 'open-save-form')
    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="save-form"]')).not.toBeNull()
    })

    ;(root.querySelector('[data-testid="save-name"]') as HTMLInputElement).value = '新站点'
    ;(root.querySelector('[data-testid="save-username"]') as HTMLInputElement).value = 'bob'
    ;(root.querySelector('[data-testid="save-password"]') as HTMLInputElement).value = '001234'
    ;(root.querySelector('[data-testid="save-tags"]') as HTMLInputElement).value = '工作'

    const form = root.querySelector('form')
    if (form === null) throw new Error('找不到保存表单')
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="result-success"]')).not.toBeNull()
    })

    const saveCall = client.calls.find((call) => call.type === 'SAVE_CREDENTIAL')
    expect(saveCall?.payload).toEqual({
      name: '新站点',
      type: 'website',
      username: 'bob',
      password: '001234',
      url: 'https://example.com',
      tagNames: ['工作']
    })
    expect(root.querySelector('[data-testid="result-success"]')?.textContent).toBe('已保存到钥匣')
  })

  it('同名冲突时显示固定文案', async () => {
    const root = setupRoot()
    const client = saveClient((type) => {
      if (type === 'GET_TAGS') return { ok: true, data: { tags: [] } }
      return {
        ok: false,
        error: { code: 'E_ACCOUNT_EXISTS', message: '该站点下已存在相同用户名的账号' }
      }
    })

    startPopup({
      root,
      client,
      resolveTarget: async () => TARGET,
      injectAndFill: async () => ({ ok: true }),
      captureLoginFields: async () => null
    })

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="open-save-form"]')).not.toBeNull()
    })
    click(root, 'open-save-form')
    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="save-form"]')).not.toBeNull()
    })

    ;(root.querySelector('[data-testid="save-name"]') as HTMLInputElement).value = '新站点'
    ;(root.querySelector('[data-testid="save-username"]') as HTMLInputElement).value = 'bob'

    const form = root.querySelector('form')
    if (form === null) throw new Error('找不到保存表单')
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="error"]')?.textContent).toBe(
        '该站点下已存在相同用户名的账号'
      )
    })
  })

  it('必填字段为空时不发送 SAVE_CREDENTIAL 并显示字段提示', async () => {
    const root = setupRoot()
    const client = saveClient(() => ({ ok: true, data: { tags: [] } }))

    startPopup({
      root,
      client,
      resolveTarget: async () => TARGET,
      injectAndFill: async () => ({ ok: true }),
      captureLoginFields: async () => null
    })

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="open-save-form"]')).not.toBeNull()
    })
    click(root, 'open-save-form')
    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="save-form"]')).not.toBeNull()
    })

    submitForm(root)

    expect(root.querySelector('[data-testid="save-error-name"]')?.textContent).toBe(
      SAVE_FIELD_ERRORS.nameRequired
    )
    expect(root.querySelector('[data-testid="save-error-username"]')?.textContent).toBe(
      SAVE_FIELD_ERRORS.usernameRequired
    )
    expect(client.calls.some((call) => call.type === 'SAVE_CREDENTIAL')).toBe(false)
    expect(root.querySelector('[data-testid="save-form"]')).not.toBeNull()
    expect(root.querySelector('[data-testid="loading"]')).toBeNull()
  })

  it('非法链接与超限标签不发送请求并显示对应提示', async () => {
    const root = setupRoot()
    const client = saveClient(() => ({ ok: true, data: { tags: [] } }))

    startPopup({
      root,
      client,
      resolveTarget: async () => TARGET,
      injectAndFill: async () => ({ ok: true }),
      captureLoginFields: async () => null
    })

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="open-save-form"]')).not.toBeNull()
    })
    click(root, 'open-save-form')
    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="save-form"]')).not.toBeNull()
    })

    ;(root.querySelector('[data-testid="save-name"]') as HTMLInputElement).value = '新站点'
    ;(root.querySelector('[data-testid="save-username"]') as HTMLInputElement).value = 'bob'
    ;(root.querySelector('[data-testid="save-url"]') as HTMLInputElement).value =
      'javascript:alert(1)'
    ;(root.querySelector('[data-testid="save-tags"]') as HTMLInputElement).value = Array.from(
      { length: 21 },
      (_, index) => `标签${index}`
    ).join(',')

    submitForm(root)

    expect(root.querySelector('[data-testid="save-error-url"]')?.textContent).toBe(
      SAVE_FIELD_ERRORS.urlInvalid
    )
    expect(root.querySelector('[data-testid="save-error-tags"]')?.textContent).toBe(
      SAVE_FIELD_ERRORS.tagsTooMany
    )
    expect(root.querySelector('[data-testid="save-error-name"]')?.textContent).toBe('')
    expect(client.calls.some((call) => call.type === 'SAVE_CREDENTIAL')).toBe(false)
  })

  it('修正后再次提交清除旧提示并发送保存请求', async () => {
    const root = setupRoot()
    const client = saveClient((type) => {
      if (type === 'GET_TAGS') return { ok: true, data: { tags: [] } }
      if (type === 'SAVE_CREDENTIAL') {
        return { ok: true, data: { outcome: 'created', credentialId: 'c9' } }
      }
      return { ok: false, error: { code: 'E_INTERNAL', message: '' } }
    })

    startPopup({
      root,
      client,
      resolveTarget: async () => TARGET,
      injectAndFill: async () => ({ ok: true }),
      captureLoginFields: async () => null
    })

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="open-save-form"]')).not.toBeNull()
    })
    click(root, 'open-save-form')
    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="save-form"]')).not.toBeNull()
    })

    submitForm(root)
    expect(root.querySelector('[data-testid="save-error-name"]')?.textContent).toBe(
      SAVE_FIELD_ERRORS.nameRequired
    )

    ;(root.querySelector('[data-testid="save-name"]') as HTMLInputElement).value = '新站点'
    ;(root.querySelector('[data-testid="save-username"]') as HTMLInputElement).value = 'bob'
    submitForm(root)

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="result-success"]')).not.toBeNull()
    })
    expect(root.querySelector('[data-testid="save-error-name"]')).toBeNull()
    expect(client.calls.filter((call) => call.type === 'SAVE_CREDENTIAL')).toHaveLength(1)
  })

  it('取消保存回到匹配列表', async () => {
    const root = setupRoot()
    const client = saveClient(() => ({ ok: true, data: { tags: [] } }))

    startPopup({
      root,
      client,
      resolveTarget: async () => TARGET,
      injectAndFill: async () => ({ ok: true }),
      captureLoginFields: async () => null
    })

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="open-save-form"]')).not.toBeNull()
    })
    click(root, 'open-save-form')
    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="save-form"]')).not.toBeNull()
    })

    click(root, 'save-cancel')

    expect(root.querySelector('[data-testid="match-list"]')).not.toBeNull()
  })
})
