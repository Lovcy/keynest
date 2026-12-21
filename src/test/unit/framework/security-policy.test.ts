import { describe, expect, it, vi } from 'vitest'
import type { App } from 'electron'
import { applySecurityPolicy } from '../../../main/security'

interface FakeContents {
  setWindowOpenHandler: ReturnType<typeof vi.fn>
  on: ReturnType<typeof vi.fn>
  session: {
    setPermissionRequestHandler: ReturnType<typeof vi.fn>
    setPermissionCheckHandler: ReturnType<typeof vi.fn>
  }
}

function installPolicy() {
  const appHandlers = new Map<string, (...args: unknown[]) => void>()
  const app = {
    on: vi.fn((event: string, listener: (...args: unknown[]) => void) => {
      appHandlers.set(event, listener)
    })
  } as unknown as App

  const contents: FakeContents = {
    setWindowOpenHandler: vi.fn(),
    on: vi.fn(),
    session: {
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn()
    }
  }

  applySecurityPolicy(app)
  const created = appHandlers.get('web-contents-created')
  expect(created).toBeTypeOf('function')
  created?.({}, contents)
  return contents
}

function contentListener(contents: FakeContents, name: string): (event: unknown) => void {
  const call = contents.on.mock.calls.find((entry) => entry[0] === name)
  if (!call) throw new Error(`missing listener: ${name}`)
  return call[1] as (event: unknown) => void
}

describe('应用安全策略', () => {
  it('拒绝新窗口并返回 deny', () => {
    const contents = installPolicy()
    const handler = contents.setWindowOpenHandler.mock.calls[0]?.[0] as (details: unknown) => {
      action: string
    }

    expect(handler({ url: 'https://example.test' })).toEqual({ action: 'deny' })
  })

  it('阻止页面导航、重定向与 webview 挂载', () => {
    const contents = installPolicy()

    for (const name of ['will-navigate', 'will-redirect', 'will-attach-webview']) {
      const event = { preventDefault: vi.fn() }
      contentListener(contents, name)(event)
      expect(event.preventDefault).toHaveBeenCalledTimes(1)
    }
  })

  it('拒绝所有权限请求与权限查询', () => {
    const contents = installPolicy()
    const requestHandler = contents.session.setPermissionRequestHandler.mock.calls[0]?.[0] as (
      webContents: unknown,
      permission: string,
      callback: (allowed: boolean) => void
    ) => void
    const checkHandler = contents.session.setPermissionCheckHandler.mock.calls[0]?.[0] as (
      webContents: unknown,
      permission: string
    ) => boolean

    const callback = vi.fn()
    requestHandler(null, 'media', callback)
    expect(callback).toHaveBeenCalledWith(false)
    expect(checkHandler(null, 'geolocation')).toBe(false)
  })
})
