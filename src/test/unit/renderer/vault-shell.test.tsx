// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/constants'
import type { WorkbenchApi } from '@shared/types/ipc'
import type { VaultPayload } from '@shared/types/vault'
import { VaultShell } from '../../../renderer/src/components/layout/VaultShell'
import { HomePage } from '../../../renderer/src/routes/HomePage'
import { useSessionStore } from '../../../renderer/src/stores/session-store'
import { useSettingsStore } from '../../../renderer/src/stores/settings-store'
import { useUiStore } from '../../../renderer/src/stores/ui-store'
import { useVaultStore } from '../../../renderer/src/stores/vault-store'

const NOW = '2026-12-21T00:00:00.000Z'

function makePayload(): VaultPayload {
  return {
    trash: [],
    schemaVersion: 5,
    vault: {
      id: 'vault-shell',
      name: '我的密码库',
      createdAt: NOW,
      updatedAt: NOW,
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    tags: [],
    images: {},
    credentials: []
  }
}

type SaveResult =
  | { ok: true; data: { savedAt: string; revision: number } }
  | {
      ok: false
      error: {
        code: 'E_FILE_MODIFIED' | 'E_FILE_LOCKED' | 'E_SAVE_FAILED'
        message: string
      }
    }

function installMockApi() {
  const api = {
    vault: {
      lock: vi.fn(async () => ({ ok: true as const, data: undefined })),
      close: vi.fn(async () => ({ ok: true as const, data: undefined })),
      save: vi.fn(async (): Promise<SaveResult> => ({
        ok: true,
        data: { savedAt: '2026-12-28T00:00:00.000Z', revision: 2 }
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

function renderShell() {
  return render(
    <MemoryRouter initialEntries={['/vault']}>
      <Routes>
        <Route element={<VaultShell />}>
          <Route path="/vault" element={<HomePage />} />
          <Route path="/vault/settings" element={<div>settings-screen</div>} />
        </Route>
        <Route path="/locked" element={<div>locked-screen</div>} />
        <Route path="/welcome" element={<div>welcome-screen</div>} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  useSessionStore.getState().applySnapshot({
    status: 'unlocked',
    filePath: 'C:/vaults/test.vault',
    vaultName: '我的密码库'
  })
  useSessionStore.getState().setBootstrapped(true)
  useUiStore.getState().resetFilters()
  useUiStore.getState().closeOverlays()
  useSettingsStore.getState().reset()
  useSettingsStore.getState().apply({ ...DEFAULT_APP_SETTINGS, recentVaults: [] })
})

describe('VaultShell', () => {
  it('左侧栏展示主要操作，设置固定在底部区域', () => {
    installMockApi()
    useVaultStore.getState().setPayload(makePayload())
    renderShell()

    const rail = screen.getByRole('complementary', { name: '密码库操作' })
    const brandLogo = rail.querySelector<HTMLImageElement>('.vault-rail-mark img')
    expect(brandLogo).not.toBeNull()
    expect(brandLogo?.getAttribute('src')).toBeTruthy()
    expect(brandLogo).toHaveAttribute('alt', '')
    expect(brandLogo).toHaveAttribute('aria-hidden', 'true')
    expect(within(rail).getByRole('button', { name: '添加凭据' })).toBeInTheDocument()
    expect(within(rail).getByRole('link', { name: '工作台' })).toBeInTheDocument()
    expect(within(rail).getByRole('button', { name: '标签管理' })).toBeInTheDocument()
    expect(within(rail).getByRole('button', { name: /导入 \/ 导出/ })).toBeInTheDocument()

    const footer = rail.querySelector('.vault-rail-footer')
    expect(footer).not.toBeNull()
    expect(within(footer as HTMLElement).getByRole('link', { name: '设置' })).toBeInTheDocument()
    expect(within(footer as HTMLElement).getByRole('button', { name: '锁定' })).toBeInTheDocument()
    expect(
      within(footer as HTMLElement).getByRole('button', { name: '关闭密码库' })
    ).toBeInTheDocument()
  })

  it('当前页面对应的导航项带选中态', () => {
    installMockApi()
    useVaultStore.getState().setPayload(makePayload())
    renderShell()

    expect(screen.getByRole('link', { name: '工作台' })).toHaveClass('is-active')
    expect(screen.getByRole('link', { name: '设置' })).not.toHaveClass('is-active')
  })

  it('点击添加凭据打开凭据表单', async () => {
    installMockApi()
    useVaultStore.getState().setPayload(makePayload())
    renderShell()

    fireEvent.click(screen.getByRole('button', { name: '添加凭据' }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('添加凭据')
  })

  it('点击标签管理打开管理弹窗', async () => {
    installMockApi()
    useVaultStore.getState().setPayload(makePayload())
    renderShell()

    fireEvent.click(screen.getByRole('button', { name: '标签管理' }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('标签')
  })

  it('点击锁定清空内存数据并进入锁定页', async () => {
    const api = installMockApi()
    useVaultStore.getState().setPayload(makePayload())
    renderShell()

    fireEvent.click(screen.getByRole('button', { name: '锁定' }))

    await screen.findByText('locked-screen')
    expect(api.vault.lock).toHaveBeenCalledWith({ reason: 'manual' })
    expect(useVaultStore.getState().payload).toBeNull()
    expect(useSessionStore.getState().status).toBe('locked')
  })

  it('点击关闭密码库回到欢迎页并重置会话', async () => {
    const api = installMockApi()
    useVaultStore.getState().setPayload(makePayload())
    renderShell()

    fireEvent.click(screen.getByRole('button', { name: '关闭密码库' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: '关闭密码库' }))

    await screen.findByText('welcome-screen')
    expect(api.vault.close).toHaveBeenCalledTimes(1)
    expect(useVaultStore.getState().payload).toBeNull()
    expect(useSessionStore.getState().status).toBe('welcome')
  })

  it('关闭密码库需确认，取消后保持当前会话', async () => {
    const api = installMockApi()
    useVaultStore.getState().setPayload(makePayload())
    renderShell()

    fireEvent.click(screen.getByRole('button', { name: '关闭密码库' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('关闭后将返回欢迎页')

    fireEvent.click(within(dialog).getByRole('button', { name: /取\s*消/ }))

    expect(api.vault.close).not.toHaveBeenCalled()
    expect(useSessionStore.getState().status).toBe('unlocked')
    expect(useVaultStore.getState().payload).not.toBeNull()
  })

  it('关闭前先落盘未保存修改', async () => {
    const api = installMockApi()
    useVaultStore.getState().setPayload(makePayload())
    useVaultStore.setState({ dirty: true })
    renderShell()

    fireEvent.click(screen.getByRole('button', { name: '关闭密码库' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: '关闭密码库' }))

    await screen.findByText('welcome-screen')
    expect(api.vault.save).toHaveBeenCalledTimes(1)
    expect(api.vault.close).toHaveBeenCalledTimes(1)
    expect(api.vault.save.mock.invocationCallOrder[0]).toBeLessThan(
      api.vault.close.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY
    )
  })

  it('落盘失败时中止关闭并显示错误', async () => {
    const api = installMockApi()
    api.vault.save.mockResolvedValueOnce({
      ok: false,
      error: { code: 'E_FILE_MODIFIED', message: '密码库已被外部修改' }
    })
    useVaultStore.getState().setPayload(makePayload())
    useVaultStore.setState({ dirty: true })
    renderShell()

    fireEvent.click(screen.getByRole('button', { name: '关闭密码库' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: '关闭密码库' }))

    await screen.findByText('密码库已被外部修改')
    expect(api.vault.close).not.toHaveBeenCalled()
    expect(useSessionStore.getState().status).toBe('unlocked')
    expect(useVaultStore.getState().payload).not.toBeNull()
  })

  it('点击设置进入设置页', async () => {
    installMockApi()
    useVaultStore.getState().setPayload(makePayload())
    renderShell()

    fireEvent.click(screen.getByRole('link', { name: '设置' }))

    await screen.findByText('settings-screen')
  })
})
