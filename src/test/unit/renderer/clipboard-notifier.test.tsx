// @vitest-environment jsdom
import { App as AntdApp } from 'antd'
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClipboardClearedEvent, WorkbenchApi } from '@shared/types/ipc'
import { ClipboardNotifier } from '../../../renderer/src/components/ClipboardNotifier'

type WorkbenchWindow = { workbench?: WorkbenchApi }

let clearedListener: ((event: ClipboardClearedEvent) => void) | null = null
const unsubscribe = vi.fn()

beforeEach(() => {
  clearedListener = null
  unsubscribe.mockClear()
  ;(window as unknown as WorkbenchWindow).workbench = {
    events: {
      onClipboardCleared: (listener: (event: ClipboardClearedEvent) => void) => {
        clearedListener = listener
        return unsubscribe
      }
    }
  } as unknown as WorkbenchApi
})

afterEach(() => {
  delete (window as unknown as WorkbenchWindow).workbench
})

describe('ClipboardNotifier', () => {
  it('清除成功时显示固定提示，文案不含复制值', async () => {
    render(
      <AntdApp>
        <ClipboardNotifier />
      </AntdApp>
    )

    act(() => clearedListener?.({ kind: 'password', cleared: true }))
    expect(await screen.findByText('剪贴板内容已自动清除')).toBeInTheDocument()
    expect(screen.queryByText(/secret/)).not.toBeInTheDocument()
  })

  it('清除失败时提示手动清理', async () => {
    render(
      <AntdApp>
        <ClipboardNotifier />
      </AntdApp>
    )

    act(() => clearedListener?.({ kind: 'pin', cleared: false }))
    expect(await screen.findByText('无法自动清除剪贴板，请手动清理')).toBeInTheDocument()
  })

  it('卸载时取消订阅', () => {
    const view = render(
      <AntdApp>
        <ClipboardNotifier />
      </AntdApp>
    )
    view.unmount()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })
})
