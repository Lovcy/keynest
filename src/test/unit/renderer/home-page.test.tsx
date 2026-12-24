// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/constants'
import type { VaultPayload } from '@shared/types/vault'
import type { WorkbenchApi } from '@shared/types/ipc'
import { HomePage } from '../../../renderer/src/routes/HomePage'
import { VaultShell } from '../../../renderer/src/components/layout/VaultShell'
import { useSessionStore } from '../../../renderer/src/stores/session-store'
import { useSettingsStore } from '../../../renderer/src/stores/settings-store'
import { useUiStore } from '../../../renderer/src/stores/ui-store'
import { useVaultStore } from '../../../renderer/src/stores/vault-store'

function makePayload(overrides: Partial<VaultPayload['vault']> = {}): VaultPayload {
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
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 },
      ...overrides
    },
    categories: [],
    tags: [],
    images: {},
    credentials: []
  }
}

function installMockApi() {
  const api = {
    vault: {
      lock: vi.fn(async () => ({ ok: true as const, data: undefined })),
      close: vi.fn(async () => ({ ok: true as const, data: undefined }))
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
    status: 'unlocked',
    filePath: 'C:/vaults/test.vault',
    vaultName: '我的密码库'
  })
  useSessionStore.getState().setBootstrapped(true)
  useUiStore.getState().resetFilters()
  useUiStore.setState({ backupReminderDismissed: false })
  useSettingsStore.getState().reset()
  useSettingsStore.getState().apply({ ...DEFAULT_APP_SETTINGS, recentVaults: [] })
})

function renderHome() {
  return render(
    <MemoryRouter initialEntries={['/vault']}>
      <Routes>
        <Route element={<VaultShell />}>
          <Route path="/vault" element={<HomePage />} />
        </Route>
        <Route path="/locked" element={<div>locked-screen</div>} />
      </Routes>
    </MemoryRouter>
  )
}

describe('HomePage', () => {
  it('点击锁定后清空内存数据并进入锁定页', async () => {
    const api = installMockApi()
    useVaultStore.getState().setPayload(makePayload())

    render(
      <MemoryRouter initialEntries={['/vault']}>
        <Routes>
          <Route element={<VaultShell />}>
            <Route path="/vault" element={<HomePage />} />
          </Route>
          <Route path="/locked" element={<div>locked-screen</div>} />
        </Routes>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: /锁\s*定/ }))

    await screen.findByText('locked-screen')
    expect(api.vault.lock).toHaveBeenCalledWith({ reason: 'manual' })
    expect(useSessionStore.getState().status).toBe('locked')
    expect(useVaultStore.getState().payload).toBeNull()
  })

  it('解锁态提供导入导出入口并打开对话框', async () => {
    installMockApi()
    useVaultStore.getState().setPayload(makePayload())

    render(
      <MemoryRouter initialEntries={['/vault']}>
        <Routes>
          <Route element={<VaultShell />}>
            <Route path="/vault" element={<HomePage />} />
          </Route>
          <Route path="/locked" element={<div>locked-screen</div>} />
        </Routes>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: /导入 \/ 导出/ }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('导入导出')
  })

  it('锁定态不显示导入导出入口', async () => {
    installMockApi()
    useSessionStore.getState().markLocked('manual')

    renderHome()

    await screen.findByText('locked-screen')
    expect(screen.queryByRole('button', { name: /导入 \/ 导出/ })).not.toBeInTheDocument()
  })

  it('存在未备份修改时显示提醒，关闭后本次运行不再出现', async () => {
    installMockApi()
    useVaultStore.getState().setPayload(makePayload())
    renderHome()

    expect(screen.getByText('建议导出加密备份')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '关闭提醒' }))

    expect(screen.queryByText('建议导出加密备份')).not.toBeInTheDocument()
    expect(useVaultStore.getState().payload?.vault.lastExportedAt).toBeNull()
  })

  it('关闭备份提醒开关后首页不显示提醒', () => {
    installMockApi()
    useSettingsStore
      .getState()
      .apply({ ...DEFAULT_APP_SETTINGS, recentVaults: [], backupReminderEnabled: false })
    useVaultStore.getState().setPayload(makePayload())
    renderHome()

    expect(screen.queryByText('建议导出加密备份')).not.toBeInTheDocument()
  })

  it('近期导出且没有新修改时不显示提醒', () => {
    installMockApi()
    const now = Date.now()
    const day = 24 * 60 * 60_000
    useVaultStore.getState().setPayload(
      makePayload({
        updatedAt: new Date(now - 2 * day).toISOString(),
        lastExportedAt: new Date(now - day).toISOString()
      })
    )
    renderHome()

    expect(screen.queryByText('建议导出加密备份')).not.toBeInTheDocument()
  })

  it('提醒条的“去导出”打开导入导出对话框', async () => {
    installMockApi()
    useVaultStore.getState().setPayload(makePayload())
    renderHome()

    fireEvent.click(screen.getByRole('button', { name: '去导出' }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('导入导出')
  })
})
