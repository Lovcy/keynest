// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ERROR_MESSAGES } from '@shared/error-codes'
import type { Result } from '@shared/types/common'
import type { BridgeMatch, BridgeRequestType, FillDataResult } from '@shared/types/bridge'
import type { BridgeClient } from '../../../../extension/lib/bridge-client'
import { startPopup } from '../../../../extension/lib/popup-controller'
import type { FillOutcome, PopupTarget } from '../../../../extension/lib/popup-controller'

const TARGET: PopupTarget = { tabId: 7, origin: 'https://example.com' }
const MATCH: BridgeMatch = {
  credentialId: 'c1',
  name: '示例站点',
  type: 'website',
  username: 'alice',
  itemCount: 1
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
      injectAndFill: async () => ({ ok: true })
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
      injectAndFill: async () => ({ ok: true })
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
      injectAndFill: async () => ({ ok: true })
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

    startPopup({ root, client, resolveTarget: async () => TARGET, injectAndFill })

    await vi.waitFor(() => {
      expect(root.querySelector('[data-testid="match-button"]')).not.toBeNull()
    })

    click(root, 'match-button')
    click(root, 'confirm-button')

    await vi.waitFor(() => {
      expect(injectAndFill).toHaveBeenCalledTimes(1)
    })
    expect(client.calls.map((call) => call.type)).toEqual(['GET_MATCHES', 'GET_FILL_DATA'])
    expect(client.calls[1]?.payload).toEqual({ credentialId: 'c1' })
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
      injectAndFill: async () => ({ ok: false, reason: 'NO_PASSWORD_FIELD' })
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
