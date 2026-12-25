// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Result } from '@shared/types/common'
import type { ExtensionInfo, WorkbenchApi } from '@shared/types/ipc'
import { ExtensionGuideCard } from '../../../renderer/src/components/settings/ExtensionGuideCard'

const INFO: ExtensionInfo = {
  extensionDir: 'C:/Program Files/KeyNest/resources/extension',
  available: true,
  extensionId: 'mielldfebdgoddhhejpplibmmkooaink',
  version: '0.2.0',
  hostRegistered: { chrome: true, edge: false }
}

interface ExtensionMocks {
  getInfo: ReturnType<typeof vi.fn>
  reveal: ReturnType<typeof vi.fn>
}

function installApi(overrides: Partial<ExtensionMocks> = {}): ExtensionMocks {
  const mocks: ExtensionMocks = {
    getInfo:
      overrides.getInfo ??
      vi.fn(async (): Promise<Result<ExtensionInfo>> => ({ ok: true, data: INFO })),
    reveal:
      overrides.reveal ?? vi.fn(async (): Promise<Result<void>> => ({ ok: true, data: undefined }))
  }

  Object.defineProperty(window, 'workbench', {
    configurable: true,
    writable: true,
    value: { extension: mocks } as unknown as WorkbenchApi
  })
  return mocks
}

afterEach(() => {
  Object.defineProperty(window, 'workbench', {
    configurable: true,
    writable: true,
    value: undefined
  })
})

describe('ExtensionGuideCard', () => {
  it('可用时展示目录、固定 ID 与桥接状态', async () => {
    installApi()
    render(<ExtensionGuideCard />)

    expect(await screen.findByText('可用')).toBeInTheDocument()
    expect(screen.getByText(INFO.extensionDir)).toBeInTheDocument()
    expect(screen.getByText(INFO.extensionId)).toBeInTheDocument()
    expect(screen.getByText('已注册')).toBeInTheDocument()
    expect(screen.getByText('未注册')).toBeInTheDocument()
  })

  it('点击打开扩展目录调用 reveal', async () => {
    const mocks = installApi()
    render(<ExtensionGuideCard />)

    await screen.findByText('可用')
    fireEvent.click(screen.getByRole('button', { name: '打开扩展目录' }))

    await waitFor(() => expect(mocks.reveal).toHaveBeenCalledTimes(1))
  })

  it('目录不可用时提示并禁用打开按钮', async () => {
    installApi({
      getInfo: vi.fn(async (): Promise<Result<ExtensionInfo>> => ({
        ok: true,
        data: { ...INFO, available: false }
      }))
    })
    render(<ExtensionGuideCard />)

    expect(await screen.findByText('不可用')).toBeInTheDocument()
    expect(screen.getByText('未找到扩展目录')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '打开扩展目录' })).toBeDisabled()
  })

  it('查询失败时展示固定错误', async () => {
    installApi({
      getInfo: vi.fn(async (): Promise<Result<ExtensionInfo>> => ({
        ok: false,
        error: { code: 'E_INTERNAL', message: '发生未知错误' }
      }))
    })
    render(<ExtensionGuideCard />)

    expect(await screen.findByText('发生未知错误')).toBeInTheDocument()
  })
})
