// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp } from 'antd'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Result } from '@shared/types/common'
import type { GeneratePasswordResult } from '@shared/types/ipc'
import { PasswordGeneratorPanel } from '../../../renderer/src/components/credentials/PasswordGeneratorPanel'
import { useVaultStore } from '../../../renderer/src/stores/vault-store'

const GENERATED = 'Generated-123!'

interface MockApiOptions {
  generate?: () => Promise<Result<GeneratePasswordResult>>
  copy?: () => Promise<Result<{ clearAt: number | null }>>
  onLocked?: (listener: () => void) => () => void
}

function installMockApi(options: MockApiOptions = {}) {
  const generate =
    options.generate ?? vi.fn(async () => ({ ok: true as const, data: { value: GENERATED } }))
  const copy = options.copy ?? vi.fn(async () => ({ ok: true as const, data: { clearAt: null } }))
  const onLocked = options.onLocked ?? vi.fn(() => () => undefined)

  ;(window as unknown as { workbench: unknown }).workbench = {
    password: { generate },
    clipboard: { copy },
    events: { onLocked }
  }

  return { generate, copy, onLocked }
}

function renderPanel(props: { onApply?: (value: string) => void; onClose?: () => void } = {}) {
  return render(
    <AntdApp>
      <PasswordGeneratorPanel
        open
        onApply={props.onApply ?? vi.fn()}
        onClose={props.onClose ?? vi.fn()}
      />
    </AntdApp>
  )
}

// 全量并行跑测试时 CPU 竞争会让异步生成超过默认 1s，统一放宽等待上限。
const ASYNC_TIMEOUT_MS = 5000

async function generatedInput(): Promise<HTMLInputElement> {
  const input = await screen.findByLabelText('生成的密码', {}, { timeout: ASYNC_TIMEOUT_MS })
  await waitFor(() => expect(input).toHaveValue(GENERATED), { timeout: ASYNC_TIMEOUT_MS })
  return input as HTMLInputElement
}

beforeEach(() => {
  useVaultStore.getState().clear()
})

afterEach(() => {
  useVaultStore.getState().clear()
  delete (window as unknown as { workbench?: unknown }).workbench
})

describe('PasswordGeneratorPanel', () => {
  it('打开后以明文展示生成结果', async () => {
    const { generate } = installMockApi()
    renderPanel()

    await generatedInput()
    expect(generate).toHaveBeenCalledTimes(1)
  })

  it('点击重新生成会再次请求生成', async () => {
    const generate = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, data: { value: 'First-123!' } })
      .mockResolvedValue({ ok: true, data: { value: 'Second-456!' } })
    installMockApi({ generate })
    renderPanel()

    await waitFor(() => expect(screen.getByLabelText('生成的密码')).toHaveValue('First-123!'), {
      timeout: ASYNC_TIMEOUT_MS
    })
    // antd 的 Button 在 innerLoading 期间会吞掉点击（handleClick 里直接 preventDefault），
    // 等 loading 态真正退出再点，否则 CI 并行竞争时会随机丢点击。
    const regenerate = screen.getByRole('button', { name: /重新生成/ })
    await waitFor(() => expect(regenerate).not.toHaveClass('ant-btn-loading'))
    fireEvent.click(regenerate)
    await waitFor(() => expect(screen.getByLabelText('生成的密码')).toHaveValue('Second-456!'), {
      timeout: ASYNC_TIMEOUT_MS
    })
    expect(generate).toHaveBeenCalledTimes(2)
  })

  it('复制走剪贴板通道且反馈不含生成结果原文', async () => {
    const copy = vi.fn(async () => ({ ok: true as const, data: { clearAt: null } }))
    installMockApi({ copy })
    renderPanel()

    await generatedInput()
    fireEvent.click(screen.getByRole('button', { name: /复\s*制/ }))

    await waitFor(() => expect(copy).toHaveBeenCalledWith({ value: GENERATED, kind: 'password' }), {
      timeout: ASYNC_TIMEOUT_MS
    })
    const feedback = await screen.findByText(/密码已复制/, {}, { timeout: ASYNC_TIMEOUT_MS })
    expect(feedback.textContent).not.toContain(GENERATED)
  })

  it('生成失败时展示错误且复制与填入不可用', async () => {
    installMockApi({
      generate: vi.fn(async () => ({
        ok: false as const,
        error: { code: 'E_INVALID_INPUT' as const, message: '输入内容不符合要求' }
      }))
    })
    renderPanel()

    expect(
      await screen.findByText('输入内容不符合要求', {}, { timeout: ASYNC_TIMEOUT_MS })
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /复\s*制/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /填\s*入/ })).toBeDisabled()
  })

  it('点击填入把生成结果交给表单并关闭面板', async () => {
    const onApply = vi.fn()
    const onClose = vi.fn()
    installMockApi()
    renderPanel({ onApply, onClose })

    await generatedInput()
    fireEvent.click(screen.getByRole('button', { name: /填\s*入/ }))

    expect(onApply).toHaveBeenCalledWith(GENERATED)
    expect(onClose).toHaveBeenCalled()
  })

  it('锁定事件清空结果并关闭面板', async () => {
    let lockedListener: (() => void) | null = null
    const onLocked = vi.fn((listener: () => void) => {
      lockedListener = listener
      return () => undefined
    })
    installMockApi({ onLocked })
    const onClose = vi.fn()
    renderPanel({ onClose })

    await generatedInput()
    act(() => lockedListener?.())

    expect(onClose).toHaveBeenCalled()
  })

  it('关闭面板时卸载内容，DOM 中不保留生成结果', async () => {
    installMockApi()
    const { rerender } = render(
      <AntdApp>
        <PasswordGeneratorPanel open onApply={vi.fn()} onClose={vi.fn()} />
      </AntdApp>
    )
    await generatedInput()

    rerender(
      <AntdApp>
        <PasswordGeneratorPanel open={false} onApply={vi.fn()} onClose={vi.fn()} />
      </AntdApp>
    )

    await waitFor(() => expect(screen.queryByLabelText('生成的密码')).not.toBeInTheDocument(), {
      timeout: ASYNC_TIMEOUT_MS
    })
  })
})
