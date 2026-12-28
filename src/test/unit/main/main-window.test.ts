import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  windowOptions: null as Record<string, unknown> | null
}))

vi.mock('electron', () => ({
  app: { isPackaged: false },
  BrowserWindow: class FakeBrowserWindow {
    constructor(options: Record<string, unknown>) {
      mocks.windowOptions = options
    }
    once(): void {}
    loadFile(): Promise<void> {
      return Promise.resolve()
    }
    loadURL(): Promise<void> {
      return Promise.resolve()
    }
  }
}))

import { createMainWindow } from '../../../main/window'

beforeEach(() => {
  mocks.windowOptions = null
})

describe('createMainWindow', () => {
  it('把解析出的背景色传给 BrowserWindow', () => {
    createMainWindow({ backgroundColor: '#181511' })
    expect(mocks.windowOptions?.backgroundColor).toBe('#181511')
  })

  it('未传入背景色时不覆盖 Electron 默认值', () => {
    createMainWindow()
    expect(mocks.windowOptions?.backgroundColor).toBeUndefined()
  })
})
