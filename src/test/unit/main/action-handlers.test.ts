import { describe, expect, it, vi } from 'vitest'
import { createActionHandlers } from '../../../main/ipc/actions'
import { ClipboardService } from '../../../main/services/clipboard'
import type { SessionService } from '../../../main/services/session'

function createHarness(
  options: { status?: 'unlocked' | 'locked'; clearSeconds?: 30 | 60 | 0 } = {}
) {
  let clipboardText = ''
  let now = 1_000
  const timers = new Map<number, () => void>()
  let nextTimerId = 1

  const service = new ClipboardService({
    adapter: {
      readText: async () => clipboardText,
      writeText: async (value) => {
        clipboardText = value
      }
    },
    timers: {
      setTimeout: (callback) => {
        const id = nextTimerId++
        timers.set(id, callback)
        return id
      },
      clearTimeout: (handle) => {
        timers.delete(handle as number)
      }
    },
    now: () => now
  })

  const openExternal = vi.fn(async () => undefined)
  const session = {
    getSession: () => ({
      status: options.status ?? 'unlocked',
      filePath: null,
      vaultName: null
    }),
    getClipboardClearSeconds: () => options.clearSeconds ?? 30
  } as unknown as SessionService

  const handlers = createActionHandlers({
    session,
    clipboard: service,
    shell: { openExternal }
  })

  return {
    handlers,
    openExternal,
    service,
    getText: () => clipboardText,
    advance: (ms: number) => {
      now += ms
    }
  }
}

describe('clipboard:copy handler', () => {
  it('锁定状态拒绝复制', async () => {
    const harness = createHarness({ status: 'locked' })
    await expect(
      harness.handlers.copy({ value: 'secret-123', kind: 'password' })
    ).rejects.toMatchObject({ code: 'E_LOCKED' })
    expect(harness.getText()).toBe('')
  })

  it('空值与未知类型返回 E_INVALID_INPUT', async () => {
    const harness = createHarness()
    await expect(harness.handlers.copy({ value: '', kind: 'password' })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
    await expect(harness.handlers.copy({ value: 'x', kind: 'notes' })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
    expect(harness.getText()).toBe('')
  })

  it('成功写入并返回按密码库设置计算的清除时间', async () => {
    const harness = createHarness({ clearSeconds: 60 })
    await expect(harness.handlers.copy({ value: 'secret-123', kind: 'password' })).resolves.toEqual(
      { clearAt: 61_000 }
    )
    expect(harness.getText()).toBe('secret-123')
  })
})

describe('shell:open-url handler', () => {
  it('锁定状态拒绝打开网站', async () => {
    const harness = createHarness({ status: 'locked' })
    await expect(harness.handlers.openUrl({ url: 'https://example.test' })).rejects.toMatchObject({
      code: 'E_LOCKED'
    })
    expect(harness.openExternal).not.toHaveBeenCalled()
  })

  it('非法协议与空白网址返回 E_INVALID_URL', async () => {
    const harness = createHarness()
    await expect(harness.handlers.openUrl({ url: 'javascript:alert(1)' })).rejects.toMatchObject({
      code: 'E_INVALID_URL'
    })
    await expect(harness.handlers.openUrl({ url: '   ' })).rejects.toMatchObject({
      code: 'E_INVALID_URL'
    })
    expect(harness.openExternal).not.toHaveBeenCalled()
  })

  it('再次规范化后交给系统浏览器', async () => {
    const harness = createHarness()
    await harness.handlers.openUrl({ url: 'example.test/login' })
    expect(harness.openExternal).toHaveBeenCalledWith('https://example.test/login')
  })

  it('系统浏览器打开失败映射为固定错误码', async () => {
    const harness = createHarness()
    harness.openExternal.mockRejectedValueOnce(new Error('shell failed'))
    await expect(harness.handlers.openUrl({ url: 'https://example.test' })).rejects.toMatchObject({
      code: 'E_OPEN_URL_FAILED'
    })
  })
})

describe('clipboard:clear handler', () => {
  it('清理仍属于本应用的内容', async () => {
    const harness = createHarness()
    await harness.handlers.copy({ value: 'secret-123', kind: 'password' })
    await harness.handlers.clear()
    expect(harness.getText()).toBe('')
  })
})

describe('password:generate handler', () => {
  const defaultOptions = {
    length: 20,
    lowercase: true,
    uppercase: true,
    digits: true,
    symbols: true,
    excludeAmbiguous: false
  }

  it('锁定状态拒绝生成', async () => {
    const harness = createHarness({ status: 'locked' })
    await expect(harness.handlers.generate(defaultOptions)).rejects.toMatchObject({
      code: 'E_LOCKED'
    })
  })

  it('长度越界返回 E_INVALID_INPUT', async () => {
    const harness = createHarness()
    await expect(harness.handlers.generate({ ...defaultOptions, length: 7 })).rejects.toMatchObject(
      {
        code: 'E_INVALID_INPUT'
      }
    )
    await expect(
      harness.handlers.generate({ ...defaultOptions, length: 129 })
    ).rejects.toMatchObject({ code: 'E_INVALID_INPUT' })
    await expect(
      harness.handlers.generate({ ...defaultOptions, length: '20' })
    ).rejects.toMatchObject({ code: 'E_INVALID_INPUT' })
  })

  it('取消全部字符集返回 E_INVALID_INPUT', async () => {
    const harness = createHarness()
    await expect(
      harness.handlers.generate({
        ...defaultOptions,
        lowercase: false,
        uppercase: false,
        digits: false,
        symbols: false
      })
    ).rejects.toMatchObject({ code: 'E_INVALID_INPUT' })
  })

  it('成功生成指定长度且四类字符均有代表', async () => {
    const harness = createHarness()
    const result = await harness.handlers.generate({ ...defaultOptions, length: 24 })
    expect(result.value).toHaveLength(24)
    expect(result.value).toMatch(/[a-z]/)
    expect(result.value).toMatch(/[A-Z]/)
    expect(result.value).toMatch(/[0-9]/)
    expect(result.value).toMatch(/[^A-Za-z0-9]/)
  })

  it('生成不写入剪贴板', async () => {
    const harness = createHarness()
    await harness.handlers.generate(defaultOptions)
    expect(harness.getText()).toBe('')
  })
})
