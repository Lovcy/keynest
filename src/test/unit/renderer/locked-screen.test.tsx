// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ErrorCode } from '@shared/error-codes'
import type { VaultPayload } from '@shared/types/vault'
import type { WorkbenchApi } from '@shared/types/ipc'
import { LockedScreen } from '../../../renderer/src/routes/LockedScreen'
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
    vault: {
      unlock: vi.fn(async (): Promise<{ ok: true; data: { payload: VaultPayload } } | Failure> => ({
        ok: true,
        data: { payload }
      }))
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
  useSessionStore.getState().applySnapshot({
    status: 'locked',
    filePath: 'C:/vaults/test.vault',
    vaultName: '我的密码库'
  })
  useSessionStore.getState().setBootstrapped(true)
  useSessionStore.getState().setError(null)
  useVaultStore.getState().clear()
})

describe('LockedScreen', () => {
  it('输入主密码解锁后进入工作台并清空密码输入', async () => {
    const api = installMockApi(makePayload())

    render(
      <MemoryRouter initialEntries={['/locked']}>
        <Routes>
          <Route path="/locked" element={<LockedScreen />} />
          <Route path="/vault" element={<div>vault-home</div>} />
        </Routes>
      </MemoryRouter>
    )

    fireEvent.change(screen.getByLabelText('主密码'), {
      target: { value: PASSWORD }
    })
    fireEvent.click(screen.getByRole('button', { name: '解锁密码库' }))

    await screen.findByText('vault-home')
    expect(api.vault.unlock).toHaveBeenCalledWith({ password: PASSWORD })
    expect(useSessionStore.getState().status).toBe('unlocked')
    expect(useVaultStore.getState().payload?.vault.name).toBe('我的密码库')
  })

  it('解锁失败时保持锁定并显示统一文案', async () => {
    const api = installMockApi(makePayload())
    api.vault.unlock.mockResolvedValueOnce({
      ok: false,
      error: { code: 'E_BAD_PASSWORD_OR_CORRUPT', message: '密码错误或文件已损坏' }
    })

    render(
      <MemoryRouter initialEntries={['/locked']}>
        <Routes>
          <Route path="/locked" element={<LockedScreen />} />
        </Routes>
      </MemoryRouter>
    )

    fireEvent.change(screen.getByLabelText('主密码'), { target: { value: 'wrong' } })
    fireEvent.click(screen.getByRole('button', { name: '解锁密码库' }))

    await screen.findByText('密码错误或文件已损坏')
    expect(useSessionStore.getState().status).toBe('locked')
    expect(useVaultStore.getState().payload).toBeNull()
  })

  it('尚未解锁时显示当前密码库文件名', () => {
    installMockApi(makePayload())
    useSessionStore.getState().applySnapshot({
      status: 'locked',
      filePath: 'C:/vaults/startup.vault',
      vaultName: null
    })

    render(
      <MemoryRouter initialEntries={['/locked']}>
        <Routes>
          <Route path="/locked" element={<LockedScreen />} />
        </Routes>
      </MemoryRouter>
    )

    expect(screen.getByText('当前密码库文件：startup.vault')).toBeInTheDocument()
  })

  it('改密锁定原因显示一次性提示', () => {
    installMockApi(makePayload())
    useSessionStore.getState().applySnapshot({
      status: 'locked',
      filePath: 'C:/vaults/test.vault',
      vaultName: '我的密码库',
      lockReason: 'password-changed'
    })

    render(
      <MemoryRouter initialEntries={['/locked']}>
        <Routes>
          <Route path="/locked" element={<LockedScreen />} />
        </Routes>
      </MemoryRouter>
    )

    expect(screen.getByText('主密码已修改，请使用新主密码解锁')).toBeInTheDocument()
  })

  it('普通锁定不显示改密提示', () => {
    installMockApi(makePayload())
    useSessionStore.getState().markLocked('manual')

    render(
      <MemoryRouter initialEntries={['/locked']}>
        <Routes>
          <Route path="/locked" element={<LockedScreen />} />
        </Routes>
      </MemoryRouter>
    )

    expect(screen.queryByText('主密码已修改，请使用新主密码解锁')).not.toBeInTheDocument()
  })
})
