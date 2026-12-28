// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/constants'
import type { Result } from '@shared/types/common'
import type { OpenVaultResult, SettingsResult, WorkbenchApi } from '@shared/types/ipc'
import type { AppSettings } from '@shared/types/settings'
import { WelcomePage } from '../../../renderer/src/routes/WelcomePage'
import { useSessionStore } from '../../../renderer/src/stores/session-store'
import { useSettingsStore } from '../../../renderer/src/stores/settings-store'

const VAULT_A = 'C:\\demo\\alpha.vault'
const VAULT_B = 'C:\\demo\\beta.vault'

function settings(overrides: Partial<AppSettings> = {}): AppSettings {
  return { ...DEFAULT_APP_SETTINGS, recentVaults: [], ...overrides }
}

function installMockApi() {
  const api = {
    vault: {
      open: vi.fn(async (): Promise<Result<OpenVaultResult>> => ({
        ok: true as const,
        data: { filePath: VAULT_A, locked: true as const }
      }))
    },
    settings: {
      forgetRecent: vi.fn(async (): Promise<Result<SettingsResult>> => ({
        ok: true as const,
        data: { settings: settings({ recentVaults: [VAULT_B] }) }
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

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/welcome']}>
      <Routes>
        <Route path="/welcome" element={<WelcomePage />} />
        <Route path="/open" element={<div>open-page</div>} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  useSettingsStore.getState().reset()
  useSettingsStore.getState().apply(settings({ recentVaults: [VAULT_A, VAULT_B] }))
  useSessionStore.setState({
    status: 'welcome',
    filePath: null,
    vaultName: null,
    bootstrapped: true,
    lockReason: null,
    error: null
  })
})

describe('WelcomePage 最近密码库', () => {
  it('三个主操作按钮尺寸一致', () => {
    installMockApi()
    renderPage()

    const buttons = ['创建密码库', '打开已有密码库', '密码库管理'].map((name) =>
      screen.getByRole('button', { name })
    )
    for (const button of buttons) {
      expect(button).toHaveClass('ant-btn-lg')
      expect(button).toHaveClass('ant-btn-block')
    }
  })

  it('展示最近密码库文件名', () => {
    installMockApi()
    renderPage()

    expect(screen.getByText('最近密码库')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'alpha.vault' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'beta.vault' })).toBeInTheDocument()
  })

  it('使用与移除按钮位于路径之后并固定在行尾', () => {
    installMockApi()
    renderPage()

    const row = screen.getByRole('button', { name: 'alpha.vault' }).closest('.recent-vault-row')
    expect(row).not.toBeNull()
    const path = within(row as HTMLElement).getByText('C:\\demo')
    const actions = row?.querySelector('.recent-vault-actions')
    expect(actions).not.toBeNull()
    const use = within(actions as HTMLElement).getByRole('button', {
      name: '使用最近密码库 alpha.vault'
    })
    const remove = within(actions as HTMLElement).getByRole('button', {
      name: '移除最近密码库 alpha.vault'
    })

    expect(
      path.compareDocumentPosition(actions as Node) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(use.compareDocumentPosition(remove) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(actions).toBe(row?.lastElementChild)
    expect(use).toHaveTextContent('使用')
    expect(remove).toHaveClass('ant-btn-dangerous')
    expect(remove).not.toHaveClass('ant-btn-text')
    expect(remove).not.toHaveTextContent('移除')
    expect(remove.querySelector('.anticon-delete')).not.toBeNull()
  })

  it('点击最近密码库打开并进入打开页', async () => {
    const api = installMockApi()
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: 'alpha.vault' }))

    await screen.findByText('open-page')
    expect(api.vault.open).toHaveBeenCalledWith({ path: VAULT_A })
    expect(useSessionStore.getState()).toMatchObject({
      status: 'locked',
      filePath: VAULT_A
    })
  })

  it('点击使用按钮与点击文件名行为一致', async () => {
    const api = installMockApi()
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: '使用最近密码库 alpha.vault' }))

    await screen.findByText('open-page')
    expect(api.vault.open).toHaveBeenCalledWith({ path: VAULT_A })
    expect(useSessionStore.getState()).toMatchObject({
      status: 'locked',
      filePath: VAULT_A
    })
  })

  it('打开失败时展示错误并允许移除记录', async () => {
    const api = installMockApi()
    api.vault.open.mockResolvedValueOnce({
      ok: false as const,
      error: { code: 'E_FILE_NOT_FOUND', message: '密码库文件不存在' }
    })
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: 'alpha.vault' }))

    expect(
      await screen.findByText('密码库文件不存在，可从最近密码库移除该记录')
    ).toBeInTheDocument()
    expect(useSessionStore.getState().status).toBe('welcome')
  })

  it('移除最近密码库后更新列表', async () => {
    const api = installMockApi()
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: '移除最近密码库 alpha.vault' }))

    await waitFor(() => expect(api.settings.forgetRecent).toHaveBeenCalledWith({ path: VAULT_A }))
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'alpha.vault' })).not.toBeInTheDocument()
    )
    expect(screen.getByRole('button', { name: 'beta.vault' })).toBeInTheDocument()
  })
})
