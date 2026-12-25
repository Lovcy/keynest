// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Result } from '@shared/types/common'
import type { SaveVaultResult, WorkbenchApi } from '@shared/types/ipc'
import type { BrowserSaveRequest } from '@shared/types/bridge'
import type { Credential, VaultPayload } from '@shared/types/vault'
import {
  handleBrowserSaveRequest,
  installBrowserSaveHandler
} from '../../../renderer/src/services/browser-save'
import { useVaultStore } from '../../../renderer/src/stores/vault-store'

const NOW = '2026-12-25T00:00:00.000Z'

function credential(overrides: Partial<Credential> = {}): Credential {
  return {
    id: 'c1',
    name: '示例凭据',
    type: 'website',
    url: '',
    typeFields: {},
    imageId: null,
    categoryId: null,
    tagIds: [],
    notes: '',
    favorite: false,
    pinned: false,
    items: [],
    createdAt: NOW,
    updatedAt: NOW,
    lastUsedAt: null,
    ...overrides
  }
}

function payload(): VaultPayload {
  return {
    trash: [],
    schemaVersion: 4,
    vault: {
      id: 'vault-1',
      name: '测试密码库',
      createdAt: NOW,
      updatedAt: NOW,
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    categories: [],
    tags: [],
    images: {},
    credentials: [credential()]
  }
}

const REQUEST: BrowserSaveRequest = {
  correlationId: 'corr-1',
  payload: {
    name: '新站点',
    type: 'website',
    username: 'new@example.test',
    password: '001234',
    url: 'https://new.test',
    tagNames: []
  }
}

function installApi(options: { saveOk?: boolean } = {}) {
  const saveReply = vi.fn(async () => ({ ok: true as const, data: undefined }))
  const save = vi.fn(async (): Promise<Result<SaveVaultResult>> =>
    options.saveOk === false
      ? {
          ok: false as const,
          error: { code: 'E_SAVE_FAILED' as const, message: '保存失败，请重试' }
        }
      : {
          ok: true as const,
          data: { savedAt: NOW, revision: 2 }
        }
  )

  ;(window as unknown as { workbench: WorkbenchApi }).workbench = {
    browser: { saveReply },
    vault: { save }
  } as unknown as WorkbenchApi

  return { saveReply, save }
}

beforeEach(() => {
  useVaultStore.getState().setPayload(payload())
})

afterEach(() => {
  useVaultStore.getState().clear()
  delete (window as unknown as { workbench?: WorkbenchApi }).workbench
})

describe('handleBrowserSaveRequest', () => {
  it('新建成功后回执保存结果', async () => {
    const { saveReply, save } = installApi()

    await handleBrowserSaveRequest(REQUEST)

    expect(save).toHaveBeenCalledTimes(1)
    expect(saveReply).toHaveBeenCalledWith({
      correlationId: 'corr-1',
      result: expect.objectContaining({ outcome: 'created' })
    })
  })

  it('同名冲突时回执 E_ACCOUNT_EXISTS 且不落盘', async () => {
    const { saveReply, save } = installApi()

    await handleBrowserSaveRequest(REQUEST)
    saveReply.mockClear()
    save.mockClear()

    await handleBrowserSaveRequest(REQUEST)

    expect(saveReply).toHaveBeenCalledWith({
      correlationId: 'corr-1',
      errorCode: 'E_ACCOUNT_EXISTS'
    })
    expect(save).not.toHaveBeenCalled()
  })

  it('密码库未解锁时回执 E_LOCKED', async () => {
    const { saveReply } = installApi()
    useVaultStore.getState().clear()

    await handleBrowserSaveRequest(REQUEST)

    expect(saveReply).toHaveBeenCalledWith({ correlationId: 'corr-1', errorCode: 'E_LOCKED' })
  })

  it('保存失败时回执保存错误码', async () => {
    const { saveReply } = installApi({ saveOk: false })

    await handleBrowserSaveRequest(REQUEST)

    expect(saveReply).toHaveBeenCalledWith({ correlationId: 'corr-1', errorCode: 'E_SAVE_FAILED' })
  })

  it('没有可用接口时不抛错', async () => {
    delete (window as unknown as { workbench?: WorkbenchApi }).workbench
    await expect(handleBrowserSaveRequest(REQUEST)).resolves.toBeUndefined()
  })

  it('回执不含提交的密码、用户名或网址', async () => {
    const { saveReply } = installApi()

    await handleBrowserSaveRequest(REQUEST)

    const serialized = JSON.stringify(saveReply.mock.calls)
    expect(serialized).not.toContain('001234')
    expect(serialized).not.toContain('new@example.test')
    expect(serialized).not.toContain('https://new.test')
  })
})

describe('installBrowserSaveHandler', () => {
  it('订阅保存请求并在收到请求时处理', async () => {
    const listenerHolder: { listener?: (request: BrowserSaveRequest) => void } = {}
    const saveReply = vi.fn(async () => ({ ok: true as const, data: undefined }))

    ;(window as unknown as { workbench: WorkbenchApi }).workbench = {
      browser: { saveReply },
      vault: {
        save: vi.fn(async () => ({ ok: true as const, data: { savedAt: NOW, revision: 2 } }))
      },
      events: {
        onBrowserSaveRequest: vi.fn((listener: (request: BrowserSaveRequest) => void) => {
          listenerHolder.listener = listener
          return () => undefined
        })
      }
    } as unknown as WorkbenchApi

    installBrowserSaveHandler()
    listenerHolder.listener?.(REQUEST)
    await vi.waitFor(() => expect(saveReply).toHaveBeenCalled())

    expect(saveReply).toHaveBeenCalledWith({
      correlationId: 'corr-1',
      result: expect.objectContaining({ outcome: 'created' })
    })
  })
})
