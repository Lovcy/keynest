import { describe, expect, it } from 'vitest'
import { ClipboardService } from '../../../main/services/clipboard'
import type { ClipboardClearedEvent } from '@shared/types/ipc'

interface ScheduledTimer {
  callback: () => void
  delayMs: number
}

function createHarness(initialText = '') {
  let text = initialText
  let writeShouldFail = false
  let readShouldFail = false
  const timers = new Map<number, ScheduledTimer>()
  let nextTimerId = 1

  const service = new ClipboardService({
    adapter: {
      readText: async () => {
        if (readShouldFail) throw new Error('read failed')
        return text
      },
      writeText: async (value) => {
        if (writeShouldFail) throw new Error('write failed')
        text = value
      }
    },
    timers: {
      setTimeout: (callback, delayMs) => {
        const id = nextTimerId++
        timers.set(id, { callback, delayMs })
        return id
      },
      clearTimeout: (handle) => {
        timers.delete(handle as number)
      }
    },
    now: () => 1_000
  })

  const events: ClipboardClearedEvent[] = []
  service.setClearedListener((event) => events.push(event))

  return {
    service,
    events,
    timers,
    getText: () => text,
    setText: (value: string) => {
      text = value
    },
    failWrites: (value: boolean) => {
      writeShouldFail = value
    },
    failReads: (value: boolean) => {
      readShouldFail = value
    },
    fireTimers: async () => {
      for (const [id, timer] of [...timers]) {
        timers.delete(id)
        timer.callback()
      }
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  }
}

describe('ClipboardService 写入与计时', () => {
  it('写入原值并返回自动清除时间，安排默认 30 秒计时', async () => {
    const harness = createHarness()
    const result = await harness.service.copy('secret-123', 'password', 30)

    expect(harness.getText()).toBe('secret-123')
    expect(result).toEqual({ clearAt: 31_000 })
    expect([...harness.timers.values()]).toEqual([
      { callback: expect.any(Function), delayMs: 30_000 }
    ])
  })

  it('设置为从不时不安排计时', async () => {
    const harness = createHarness()
    expect(await harness.service.copy('secret-123', 'password', 0)).toEqual({ clearAt: null })
    expect(harness.timers.size).toBe(0)
  })

  it('新复制取消旧计时并重置到期时间', async () => {
    const harness = createHarness()
    await harness.service.copy('first', 'username', 30)
    const firstTimerId = [...harness.timers.keys()][0]

    await harness.service.copy('second', 'password', 60)
    expect(harness.timers.has(firstTimerId)).toBe(false)
    expect([...harness.timers.values()].map((timer) => timer.delayMs)).toEqual([60_000])
  })

  it('写入失败返回固定剪贴板错误', async () => {
    const harness = createHarness()
    harness.failWrites(true)
    await expect(harness.service.copy('secret-123', 'password', 30)).rejects.toMatchObject({
      code: 'E_CLIPBOARD_FAILED'
    })
    expect(harness.timers.size).toBe(0)
  })
})

describe('ClipboardService 到期清理', () => {
  it('内容未变时清空并通知成功', async () => {
    const harness = createHarness()
    await harness.service.copy('secret-123', 'password', 30)
    await harness.fireTimers()

    expect(harness.getText()).toBe('')
    expect(harness.events).toEqual([{ kind: 'password', cleared: true }])
  })

  it('内容已被替换时不清除也不通知', async () => {
    const harness = createHarness()
    await harness.service.copy('secret-123', 'password', 30)
    harness.setText('用户后来复制的内容')
    await harness.fireTimers()

    expect(harness.getText()).toBe('用户后来复制的内容')
    expect(harness.events).toEqual([])
  })

  it('读取失败时通知清理失败且不覆盖剪贴板', async () => {
    const harness = createHarness()
    await harness.service.copy('secret-123', 'pin', 30)
    harness.failReads(true)
    await harness.fireTimers()

    expect(harness.getText()).toBe('secret-123')
    expect(harness.events).toEqual([{ kind: 'pin', cleared: false }])
  })

  it('清空写入失败时通知清理失败', async () => {
    const harness = createHarness()
    await harness.service.copy('secret-123', 'card-number', 30)
    harness.failWrites(true)
    await harness.fireTimers()

    expect(harness.getText()).toBe('secret-123')
    expect(harness.events).toEqual([{ kind: 'card-number', cleared: false }])
  })
})

describe('ClipboardService 锁定与退出', () => {
  it('没有本应用内容时不通知', async () => {
    const harness = createHarness('用户自己的内容')
    expect(await harness.service.clearIfOwned()).toBeNull()
    expect(harness.getText()).toBe('用户自己的内容')
    expect(harness.events).toEqual([])
  })

  it('dispose 取消计时并清理仍属于本应用的内容', async () => {
    const harness = createHarness()
    await harness.service.copy('secret-123', 'username', 30)

    expect(await harness.service.dispose()).toEqual({ kind: 'username', cleared: true })
    expect(harness.getText()).toBe('')
    expect(harness.timers.size).toBe(0)
    expect(harness.events).toEqual([{ kind: 'username', cleared: true }])
  })
})
