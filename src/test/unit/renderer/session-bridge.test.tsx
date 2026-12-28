// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/constants'
import type {
  AppBootstrap,
  LockedEvent,
  LockPendingEvent,
  OpenVaultResult,
  SessionSnapshot,
  SettingsResult
} from '@shared/types/ipc'
import type { Result } from '@shared/types/common'
import type { WorkbenchApi } from '@shared/types/ipc'
import {
  SessionBridge,
  resetSessionBridgeBootstrapForTests
} from '../../../renderer/src/components/SessionBridge'
import { EntryRedirect } from '../../../renderer/src/routes/EntryRedirect'
import { useSessionStore } from '../../../renderer/src/stores/session-store'
import { useSettingsStore } from '../../../renderer/src/stores/settings-store'
import { useUiStore } from '../../../renderer/src/stores/ui-store'

let lockPendingListener: ((event: LockPendingEvent) => void) | null = null
let lockedListener: ((event: LockedEvent) => void) | null = null

function installMockApi() {
  const api = {
    app: {
      bootstrap: vi.fn(async (): Promise<Result<AppBootstrap>> => ({
        ok: true as const,
        data: {
          settings: { ...DEFAULT_APP_SETTINGS },
          recentVaults: [...DEFAULT_APP_SETTINGS.recentVaults],
          version: '0.2.0',
          platform: 'win32'
        }
      }))
    },
    settings: {
      update: vi.fn(async (): Promise<Result<SettingsResult>> => ({
        ok: true as const,
        data: { settings: { ...DEFAULT_APP_SETTINGS } }
      })),
      forgetRecent: vi.fn(async (): Promise<Result<SettingsResult>> => ({
        ok: true as const,
        data: { settings: { ...DEFAULT_APP_SETTINGS } }
      }))
    },
    vault: {
      getSession: vi.fn(async (): Promise<Result<SessionSnapshot>> => ({
        ok: true as const,
        data: { status: 'welcome' as const, filePath: null, vaultName: null }
      })),
      open: vi.fn(async (): Promise<Result<OpenVaultResult>> => ({
        ok: true as const,
        data: { filePath: 'C:\\demo\\last.vault', locked: true as const }
      })),
      lock: vi.fn(async () => ({ ok: true as const, data: undefined })),
      close: vi.fn(async () => ({ ok: true as const, data: undefined }))
    },
    session: {
      touch: vi.fn(async () => ({ ok: true as const, data: undefined }))
    },
    events: {
      onLocked: vi.fn((listener: (event: LockedEvent) => void) => {
        lockedListener = listener
        return () => undefined
      }),
      onLockPending: vi.fn((listener: (event: LockPendingEvent) => void) => {
        lockPendingListener = listener
        return () => undefined
      }),
      onSaveError: vi.fn(() => () => undefined),
      onBrowserSaveRequest: vi.fn(() => () => undefined)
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
  lockPendingListener = null
  lockedListener = null
  resetSessionBridgeBootstrapForTests()
  useSettingsStore.getState().reset()
  useUiStore.getState().resetFilters()
  useSessionStore.setState({
    status: 'boot',
    filePath: null,
    vaultName: null,
    bootstrapped: false,
    lockReason: null,
    error: null
  })
})

function NavigationProbe() {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => navigate('/next')}>
      go-next
    </button>
  )
}

function LocationProbe() {
  const location = useLocation()
  return <div>{location.pathname}</div>
}

describe('SessionBridge', () => {
  it('引导会话后限制活动上报频率', async () => {
    const api = installMockApi()
    render(
      <MemoryRouter>
        <SessionBridge>
          <div>bridge-child</div>
        </SessionBridge>
      </MemoryRouter>
    )

    await screen.findByText('bridge-child')
    expect(api.vault.getSession).toHaveBeenCalledTimes(1)
    expect(useSessionStore.getState().status).toBe('welcome')

    fireEvent.pointerDown(window)
    fireEvent.pointerDown(window)
    expect(api.session.touch).toHaveBeenCalledTimes(1)
  })

  it('收到 lock-pending 时先刷新保存再请求锁定', async () => {
    const api = installMockApi()
    render(
      <MemoryRouter>
        <SessionBridge>
          <div>bridge-child</div>
        </SessionBridge>
      </MemoryRouter>
    )

    await screen.findByText('bridge-child')
    expect(lockPendingListener).not.toBeNull()

    await act(async () => {
      lockPendingListener?.({ deadline: Date.now() + 2_000 })
    })

    await waitFor(() => expect(api.vault.lock).toHaveBeenCalledWith({ reason: 'idle' }))
  })

  it('路由变化不重复初始化也不触发会话锁定', async () => {
    const api = installMockApi()
    api.vault.getSession
      .mockResolvedValueOnce({
        ok: true as const,
        data: { status: 'welcome' as const, filePath: null, vaultName: null }
      })
      .mockResolvedValue({
        ok: true as const,
        data: {
          status: 'unlocked' as const,
          filePath: 'C:\\demo\\fake.vault',
          vaultName: 'fake'
        }
      })

    render(
      <MemoryRouter initialEntries={['/start']}>
        <SessionBridge>
          <NavigationProbe />
          <Routes>
            <Route path="/next" element={<div>next-page</div>} />
          </Routes>
        </SessionBridge>
      </MemoryRouter>
    )

    fireEvent.click(await screen.findByRole('button', { name: 'go-next' }))
    await screen.findByText('next-page')

    await waitFor(() => expect(api.vault.getSession).toHaveBeenCalledTimes(1))
    expect(api.vault.lock).not.toHaveBeenCalled()
  })

  it('同一渲染进程内重新挂载不重复初始化也不锁定', async () => {
    const api = installMockApi()
    api.vault.getSession.mockResolvedValue({
      ok: true as const,
      data: {
        status: 'unlocked' as const,
        filePath: 'C:\\demo\\fake.vault',
        vaultName: 'fake'
      }
    })

    const first = render(
      <MemoryRouter>
        <SessionBridge>
          <div>bridge-child</div>
        </SessionBridge>
      </MemoryRouter>
    )
    await screen.findByText('bridge-child')
    expect(api.vault.lock).toHaveBeenCalledTimes(1)

    first.unmount()
    render(
      <MemoryRouter>
        <SessionBridge>
          <div>bridge-child-again</div>
        </SessionBridge>
      </MemoryRouter>
    )
    await screen.findByText('bridge-child-again')

    expect(api.vault.getSession).toHaveBeenCalledTimes(1)
    expect(api.vault.lock).toHaveBeenCalledTimes(1)
  })

  it('已在主进程解锁的会话在渲染时只请求锁定一次', async () => {
    const api = installMockApi()
    api.vault.getSession.mockResolvedValue({
      ok: true as const,
      data: {
        status: 'unlocked' as const,
        filePath: 'C:\\demo\\fake.vault',
        vaultName: 'fake'
      }
    })

    render(
      <MemoryRouter>
        <SessionBridge>
          <div>bridge-child</div>
        </SessionBridge>
      </MemoryRouter>
    )

    await screen.findByText('bridge-child')
    expect(api.vault.lock).toHaveBeenCalledTimes(1)
    expect(api.vault.lock).toHaveBeenCalledWith({ reason: 'renderer-reload' })
    expect(useSessionStore.getState().status).toBe('locked')
  })

  it('锁定态从普通页面回到锁定页', async () => {
    installMockApi()
    render(
      <MemoryRouter initialEntries={['/vault/settings']}>
        <SessionBridge>
          <LocationProbe />
        </SessionBridge>
      </MemoryRouter>
    )

    await screen.findByText('/vault/settings')
    act(() => useSessionStore.getState().markLocked('manual'))

    await screen.findByText('/locked')
  })

  it('打开页在锁定态保持原位以输入主密码', async () => {
    installMockApi()
    render(
      <MemoryRouter initialEntries={['/open']}>
        <SessionBridge>
          <LocationProbe />
        </SessionBridge>
      </MemoryRouter>
    )

    await screen.findByText('/open')
    act(() => useSessionStore.getState().markLocked('manual'))

    await waitFor(() => expect(useSessionStore.getState().status).toBe('locked'))
    expect(screen.getByText('/open')).toBeInTheDocument()
  })

  it('密码库管理页在锁定态保持原位以切换密码库', async () => {
    installMockApi()
    render(
      <MemoryRouter initialEntries={['/vaults']}>
        <SessionBridge>
          <LocationProbe />
        </SessionBridge>
      </MemoryRouter>
    )

    await screen.findByText('/vaults')
    act(() => useSessionStore.getState().markLocked('manual'))

    await waitFor(() => expect(useSessionStore.getState().status).toBe('locked'))
    expect(screen.getByText('/vaults')).toBeInTheDocument()
  })

  it('锁定事件清空搜索词与筛选条件', async () => {
    installMockApi()
    render(
      <MemoryRouter>
        <SessionBridge>
          <div>bridge-child</div>
        </SessionBridge>
      </MemoryRouter>
    )
    await screen.findByText('bridge-child')

    useUiStore.getState().setSearchQuery('secret query')
    useUiStore.getState().setTypeFilter('game')
    useUiStore.getState().setFilters({ tagIds: ['tag-1'] })

    act(() => lockedListener?.({ reason: 'manual' }))

    expect(useUiStore.getState()).toMatchObject({
      searchQuery: '',
      typeFilter: null,
      tagIds: []
    })
  })

  it('引导到非解锁状态时清空搜索与筛选', async () => {
    installMockApi()
    useUiStore.getState().setSearchQuery('secret query')
    useUiStore.getState().setFilters({ tagIds: ['tag-1'] })

    render(
      <MemoryRouter>
        <SessionBridge>
          <div>bridge-child</div>
        </SessionBridge>
      </MemoryRouter>
    )
    await screen.findByText('bridge-child')

    expect(useUiStore.getState()).toMatchObject({
      searchQuery: '',
      typeFilter: null,
      tagIds: []
    })
  })

  it('开启启动打开时自动打开上次密码库并进入锁定态', async () => {
    const api = installMockApi()
    const lastVaultPath = 'C:\\demo\\last.vault'
    api.app.bootstrap.mockResolvedValueOnce({
      ok: true as const,
      data: {
        settings: {
          ...DEFAULT_APP_SETTINGS,
          openLastVaultOnStart: true,
          lastVaultPath,
          recentVaults: [lastVaultPath]
        },
        recentVaults: [lastVaultPath],
        version: '0.2.0',
        platform: 'win32'
      }
    })

    render(
      <MemoryRouter>
        <SessionBridge>
          <div>bridge-child</div>
        </SessionBridge>
      </MemoryRouter>
    )
    await screen.findByText('bridge-child')

    expect(api.vault.open).toHaveBeenCalledWith({ path: lastVaultPath })
    expect(useSessionStore.getState()).toMatchObject({
      status: 'locked',
      filePath: lastVaultPath,
      startupFallback: null
    })
    expect(useSettingsStore.getState().settings.recentVaults).toEqual([lastVaultPath])
  })

  it('上次密码库无法打开时进入打开密码库页并提示', async () => {
    const api = installMockApi()
    const lastVaultPath = 'C:\\demo\\missing.vault'
    api.app.bootstrap.mockResolvedValueOnce({
      ok: true as const,
      data: {
        settings: {
          ...DEFAULT_APP_SETTINGS,
          openLastVaultOnStart: true,
          lastVaultPath
        },
        recentVaults: [lastVaultPath],
        version: '0.2.0',
        platform: 'win32'
      }
    })
    api.vault.open.mockResolvedValueOnce({
      ok: false as const,
      error: { code: 'E_FILE_NOT_FOUND', message: '密码库文件不存在' }
    })

    render(
      <MemoryRouter>
        <SessionBridge>
          <div>bridge-child</div>
        </SessionBridge>
      </MemoryRouter>
    )
    await screen.findByText('bridge-child')

    expect(useSessionStore.getState().status).toBe('welcome')
    expect(useSessionStore.getState().startupFallback).toBe('open-vault')
    expect(useSessionStore.getState().error).toBe('无法打开上次密码库，请重新选择密码库文件')
  })

  it('没有历史密码库时停留在欢迎态且不提示错误', async () => {
    const api = installMockApi()
    api.app.bootstrap.mockResolvedValueOnce({
      ok: true as const,
      data: {
        settings: { ...DEFAULT_APP_SETTINGS, openLastVaultOnStart: true },
        recentVaults: [],
        version: '0.2.0',
        platform: 'win32'
      }
    })

    render(
      <MemoryRouter>
        <SessionBridge>
          <div>bridge-child</div>
        </SessionBridge>
      </MemoryRouter>
    )
    await screen.findByText('bridge-child')

    expect(api.vault.open).not.toHaveBeenCalled()
    expect(useSessionStore.getState().status).toBe('welcome')
    expect(useSessionStore.getState().startupFallback).toBeNull()
    expect(useSessionStore.getState().error).toBeNull()
  })

  it('关闭启动打开时不自动打开密码库', async () => {
    const api = installMockApi()
    api.app.bootstrap.mockResolvedValueOnce({
      ok: true as const,
      data: {
        settings: {
          ...DEFAULT_APP_SETTINGS,
          openLastVaultOnStart: false,
          lastVaultPath: 'C:\\demo\\last.vault'
        },
        recentVaults: ['C:\\demo\\last.vault'],
        version: '0.2.0',
        platform: 'win32'
      }
    })

    render(
      <MemoryRouter>
        <SessionBridge>
          <div>bridge-child</div>
        </SessionBridge>
      </MemoryRouter>
    )
    await screen.findByText('bridge-child')

    expect(api.vault.open).not.toHaveBeenCalled()
    expect(useSessionStore.getState().status).toBe('welcome')
  })
})

describe('EntryRedirect', () => {
  function renderEntry(): void {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<EntryRedirect />} />
          <Route path="/open" element={<div>open-page</div>} />
          <Route path="/welcome" element={<div>welcome-page</div>} />
          <Route path="/locked" element={<div>locked-page</div>} />
          <Route path="/vault" element={<div>vault-page</div>} />
        </Routes>
      </MemoryRouter>
    )
  }

  it('启动回退标记存在时进入打开密码库页', async () => {
    useSessionStore.setState({ status: 'welcome', startupFallback: 'open-vault' })
    renderEntry()
    await screen.findByText('open-page')
  })

  it('没有回退标记时进入欢迎页', async () => {
    useSessionStore.setState({ status: 'welcome', startupFallback: null })
    renderEntry()
    await screen.findByText('welcome-page')
  })
})
