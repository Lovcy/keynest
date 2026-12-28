// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { WorkbenchApi } from '@shared/types/ipc'
import type { VaultLibraryEntry } from '@shared/types/settings'
import { VaultLibraryPage } from '../../../renderer/src/routes/VaultLibraryPage'
import { useSessionStore } from '../../../renderer/src/stores/session-store'
import { useSettingsStore } from '../../../renderer/src/stores/settings-store'
import { useUiStore } from '../../../renderer/src/stores/ui-store'
import { useVaultStore } from '../../../renderer/src/stores/vault-store'

const NOW = '2026-12-28T10:00:00.000Z'

function entry(overrides: Partial<VaultLibraryEntry> = {}): VaultLibraryEntry {
  return {
    path: 'C:/vaults/work.vault',
    alias: '工作',
    addedAt: NOW,
    lastOpenedAt: NOW,
    ...overrides
  }
}

function installMockApi(
  overrides: {
    libraryList?: VaultLibraryEntry[]
    saveOk?: boolean
  } = {}
) {
  const api = {
    vault: {
      libraryList: vi.fn(async () => ({
        ok: true as const,
        data: { vaultLibrary: overrides.libraryList ?? [entry()] }
      })),
      libraryAdd: vi.fn(async () => ({ ok: true as const, data: { vaultLibrary: [entry()] } })),
      libraryRemove: vi.fn(async () => ({ ok: true as const, data: { vaultLibrary: [] } })),
      libraryRename: vi.fn(async () => ({
        ok: true as const,
        data: { vaultLibrary: [entry({ alias: '新名' })] }
      })),
      revealPath: vi.fn(async () => ({ ok: true as const, data: undefined })),
      close: vi.fn(async () => ({ ok: true as const, data: undefined })),
      open: vi.fn(async () => ({
        ok: true as const,
        data: { filePath: 'C:/vaults/work.vault', locked: true as const }
      })),
      save: vi.fn(async () =>
        overrides.saveOk === false
          ? {
              ok: false as const,
              error: { code: 'E_FILE_MODIFIED' as const, message: '密码库已被外部修改' }
            }
          : {
              ok: true as const,
              data: { savedAt: NOW, revision: 2 }
            }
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

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/vaults']}>
      <Routes>
        <Route path="/vaults" element={<VaultLibraryPage />} />
        <Route path="/open" element={<div>open-screen</div>} />
        <Route path="/create" element={<div>create-screen</div>} />
        <Route path="/welcome" element={<div>welcome-screen</div>} />
        <Route path="/vault/settings" element={<div>settings-screen</div>} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  useSessionStore.getState().applySnapshot({
    status: 'unlocked',
    filePath: 'C:/vaults/work.vault',
    vaultName: '工作密码库'
  })
  useSessionStore.getState().setBootstrapped(true)
  useSessionStore.getState().setVaultLibrary([])
  useVaultStore.getState().clear()
  useUiStore.getState().resetFilters()
  useSettingsStore.getState().reset()
})

describe('VaultLibraryPage', () => {
  it('展示清单条目与最近打开时间', async () => {
    installMockApi()
    renderPage()

    const list = await screen.findByTestId('vault-library-list')
    expect(within(list).getByText('工作')).toBeInTheDocument()
    expect(within(list).getByText('C:/vaults/work.vault')).toBeInTheDocument()
    expect(within(list).getByText(/最近打开/)).toBeInTheDocument()
  })

  it('行内主内容与操作按钮分区渲染，路径不被挤成窄列', async () => {
    installMockApi()
    renderPage()

    const list = await screen.findByTestId('vault-library-list')
    const main = list.querySelector('.vault-library-main')
    const actions = list.querySelector('.vault-library-actions')

    expect(main).not.toBeNull()
    expect(actions).not.toBeNull()
    expect(within(main as HTMLElement).getByText('C:/vaults/work.vault')).toBeInTheDocument()
    expect(
      within(actions as HTMLElement).getByRole('button', { name: '重命名' })
    ).toBeInTheDocument()
  })

  it('未解锁且无别名时显示文件名', async () => {
    installMockApi({ libraryList: [entry({ path: 'C:/vaults/personal.vault', alias: null })] })
    useSessionStore.getState().applySnapshot({
      status: 'locked',
      filePath: 'C:/vaults/personal.vault',
      vaultName: null
    })
    renderPage()

    const list = await screen.findByTestId('vault-library-list')
    expect(within(list).getByText('personal.vault')).toBeInTheDocument()
  })

  it('切换前落盘并关闭当前库，再打开目标库', async () => {
    const api = installMockApi({
      libraryList: [entry({ path: 'C:/vaults/other.vault', alias: '其他' })]
    })
    useVaultStore.getState().setPayload({
      trash: [],
      schemaVersion: 5,
      vault: {
        id: 'vault-1',
        name: '工作密码库',
        createdAt: NOW,
        updatedAt: NOW,
        revision: 1,
        lastExportedAt: null,
        settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
      },
      tags: [],
      images: {},
      credentials: []
    })
    useVaultStore.setState({ dirty: true })
    renderPage()

    const list = await screen.findByTestId('vault-library-list')
    fireEvent.click(within(list).getByRole('button', { name: '切换' }))

    await screen.findByText('open-screen')
    expect(api.vault.save).toHaveBeenCalledTimes(1)
    expect(api.vault.close).toHaveBeenCalledTimes(1)
    expect(api.vault.open).toHaveBeenCalledWith({ path: 'C:/vaults/other.vault' })
    expect(api.vault.save.mock.invocationCallOrder[0]).toBeLessThan(
      api.vault.close.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY
    )
    expect(useVaultStore.getState().payload).toBeNull()
  })

  it('落盘失败时中止切换且不打开目标库', async () => {
    const api = installMockApi({
      libraryList: [entry({ path: 'C:/vaults/other.vault', alias: '其他' })],
      saveOk: false
    })
    useVaultStore.getState().setPayload({
      trash: [],
      schemaVersion: 5,
      vault: {
        id: 'vault-1',
        name: '工作密码库',
        createdAt: NOW,
        updatedAt: NOW,
        revision: 1,
        lastExportedAt: null,
        settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
      },
      tags: [],
      images: {},
      credentials: []
    })
    useVaultStore.setState({ dirty: true })
    renderPage()

    const list = await screen.findByTestId('vault-library-list')
    fireEvent.click(within(list).getByRole('button', { name: '切换' }))

    await screen.findByText('密码库已被外部修改')
    expect(api.vault.close).not.toHaveBeenCalled()
    expect(api.vault.open).not.toHaveBeenCalled()
  })

  it('重命名调用 libraryRename 并刷新清单', async () => {
    const api = installMockApi()
    renderPage()

    const list = await screen.findByTestId('vault-library-list')
    fireEvent.click(within(list).getByRole('button', { name: '重命名' }))

    const dialog = await screen.findByRole('dialog')
    const input = within(dialog).getByPlaceholderText('例如：工作')
    fireEvent.change(input, { target: { value: '新名' } })
    fireEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))

    await waitFor(() =>
      expect(api.vault.libraryRename).toHaveBeenCalledWith({
        path: 'C:/vaults/work.vault',
        alias: '新名'
      })
    )
    await waitFor(() => expect(useSessionStore.getState().vaultLibrary[0]?.alias).toBe('新名'))
  })

  it('移除需二次确认，确认后调用 libraryRemove', async () => {
    const api = installMockApi()
    renderPage()

    const list = await screen.findByTestId('vault-library-list')
    fireEvent.click(within(list).getByRole('button', { name: '移除' }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('磁盘上的 .vault 文件')
    fireEvent.click(within(dialog).getByRole('button', { name: /移\s*除/ }))

    await waitFor(() =>
      expect(api.vault.libraryRemove).toHaveBeenCalledWith({
        path: 'C:/vaults/work.vault'
      })
    )
  })

  it('空清单展示空状态', async () => {
    installMockApi({ libraryList: [] })
    renderPage()

    await screen.findByText('还没有登记任何密码库')
  })

  it('查看所在文件夹调用 revealPath', async () => {
    const api = installMockApi()
    renderPage()

    const list = await screen.findByTestId('vault-library-list')
    fireEvent.click(within(list).getByRole('button', { name: '所在文件夹' }))

    await waitFor(() =>
      expect(api.vault.revealPath).toHaveBeenCalledWith({ path: 'C:/vaults/work.vault' })
    )
  })
})
