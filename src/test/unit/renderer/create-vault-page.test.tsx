// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ErrorCode } from '@shared/error-codes'
import type { VaultPayload } from '@shared/types/vault'
import type { WorkbenchApi } from '@shared/types/ipc'
import { CreateVaultPage } from '../../../renderer/src/routes/CreateVaultPage'
import { useSessionStore } from '../../../renderer/src/stores/session-store'
import { useVaultStore } from '../../../renderer/src/stores/vault-store'

const PASSWORD = 'correct horse battery staple'

interface Failure {
  ok: false
  error: { code: ErrorCode; message: string }
}

function makePayload(): VaultPayload {
  const now = '2026-12-17T00:00:00.000Z'
  return {
    trash: [],
    schemaVersion: 4,
    vault: {
      id: '0f6c2c3e-8a1b-4c9e-9f7a-2b1d3e4f5a6b',
      name: '我的密码库',
      createdAt: now,
      updatedAt: now,
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    categories: [],
    tags: [],
    images: {},
    credentials: []
  }
}

function installMockApi(payload: VaultPayload) {
  const api = {
    dialog: {
      pickNewVaultPath: vi.fn(async () => ({
        ok: true as const,
        data: { path: 'C:/vaults/test.vault' }
      }))
    },
    vault: {
      create: vi.fn(
        async (): Promise<
          { ok: true; data: { payload: VaultPayload; meta: VaultPayload['vault'] } } | Failure
        > => ({ ok: true, data: { payload, meta: payload.vault } })
      )
    }
  }
  Object.defineProperty(window, 'workbench', {
    configurable: true,
    writable: true,
    value: api as unknown as WorkbenchApi
  })
  return api
}

beforeEach(() => {
  useSessionStore.getState().applySnapshot({ status: 'welcome', filePath: null, vaultName: null })
  useSessionStore.getState().setBootstrapped(true)
  useSessionStore.getState().setError(null)
  useVaultStore.getState().clear()
})

describe('CreateVaultPage', () => {
  it('填写表单后调用创建接口并进入工作台', async () => {
    const payload = makePayload()
    const api = installMockApi(payload)

    render(
      <MemoryRouter initialEntries={['/create']}>
        <Routes>
          <Route path="/create" element={<CreateVaultPage />} />
          <Route path="/vault" element={<div>vault-home</div>} />
        </Routes>
      </MemoryRouter>
    )

    fireEvent.change(screen.getByLabelText('密码库名称'), {
      target: { value: '我的密码库' }
    })
    fireEvent.change(screen.getByLabelText('主密码'), {
      target: { value: PASSWORD }
    })
    fireEvent.change(screen.getByLabelText('确认主密码'), {
      target: { value: PASSWORD }
    })
    fireEvent.click(screen.getByRole('button', { name: '选择位置并创建' }))

    await screen.findByText('vault-home')
    expect(api.vault.create).toHaveBeenCalledWith({
      path: 'C:/vaults/test.vault',
      name: '我的密码库',
      password: PASSWORD,
      autoLockMinutes: 15
    })
    expect(useSessionStore.getState().status).toBe('unlocked')
    expect(useVaultStore.getState().payload?.vault.name).toBe('我的密码库')
  })

  it('创建失败时显示固定错误文案且保持欢迎态', async () => {
    const payload = makePayload()
    const api = installMockApi(payload)
    api.vault.create.mockResolvedValueOnce({
      ok: false,
      error: { code: 'E_SAVE_FAILED', message: '保存失败，请重试' }
    })

    render(
      <MemoryRouter initialEntries={['/create']}>
        <Routes>
          <Route path="/create" element={<CreateVaultPage />} />
        </Routes>
      </MemoryRouter>
    )

    fireEvent.change(screen.getByLabelText('密码库名称'), { target: { value: '我的密码库' } })
    fireEvent.change(screen.getByLabelText('主密码'), { target: { value: PASSWORD } })
    fireEvent.change(screen.getByLabelText('确认主密码'), { target: { value: PASSWORD } })
    fireEvent.click(screen.getByRole('button', { name: '选择位置并创建' }))

    await waitFor(() => expect(screen.getByText('保存失败，请重试')).toBeInTheDocument())
    expect(useSessionStore.getState().status).toBe('welcome')
    expect(useVaultStore.getState().payload).toBeNull()
  })
})
