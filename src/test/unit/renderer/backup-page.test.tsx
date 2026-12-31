// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { App as AntdApp } from 'antd'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/constants'
import type { Result } from '@shared/types/common'
import type {
  BackupInfo,
  BackupListResult,
  BackupRestoreResult,
  BackupStats,
  BackupVerifyResult
} from '@shared/types/backup'
import type { WorkbenchApi } from '@shared/types/ipc'
import type { AppSettings } from '@shared/types/settings'
import type { VaultPayload } from '@shared/types/vault'
import { BackupPage } from '../../../renderer/src/routes/BackupPage'
import { useSettingsStore } from '../../../renderer/src/stores/settings-store'
import { useVaultStore } from '../../../renderer/src/stores/vault-store'

const NOW = '2026-12-24T00:00:00.000Z'
const OLDER = '2026-12-20T00:00:00.000Z'
const DELAY_MS = 300_000
const NEXT_RUN_AT = '2026-12-24T02:05:00.000Z'

const NEW_BACKUP: BackupInfo = {
  path: 'C:/vaults/.backup-20261224100000000.vault',
  createdAt: NOW,
  size: 2048,
  relation: 'changed'
}
const OLD_BACKUP: BackupInfo = {
  path: 'C:/vaults/.backup-20261220100000000.vault',
  createdAt: OLDER,
  size: 1024,
  relation: 'identical'
}
const STATS: BackupStats = { credentials: 3, items: 5, images: 1 }

function listResult(
  backups: BackupInfo[],
  nextRunAt: string | null = null
): Result<BackupListResult> {
  return { ok: true, data: { backups, autoBackup: { delayMs: DELAY_MS, nextRunAt } } }
}

function makePayload(): VaultPayload {
  return {
    trash: [],
    schemaVersion: 5,
    vault: {
      id: 'vault-current',
      name: '当前密码库',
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

interface BackupApiMocks {
  list: ReturnType<typeof vi.fn>
  create: ReturnType<typeof vi.fn>
  verify: ReturnType<typeof vi.fn>
  restore: ReturnType<typeof vi.fn>
  updateSettings: ReturnType<typeof vi.fn>
}

function installApi(overrides: Partial<BackupApiMocks> = {}): BackupApiMocks {
  const mocks: BackupApiMocks = {
    list: vi.fn(async (): Promise<Result<BackupListResult>> => listResult([])),
    create: vi.fn(async (): Promise<Result<BackupInfo>> => ({ ok: true, data: NEW_BACKUP })),
    verify: vi.fn(async (): Promise<Result<BackupVerifyResult>> => ({
      ok: true,
      data: { createdAt: NOW, stats: STATS }
    })),
    restore: vi.fn(async (): Promise<Result<BackupRestoreResult>> => ({
      ok: true,
      data: { createdAt: NOW, stats: STATS, payload: makePayload() }
    })),
    updateSettings: vi.fn(async (patch: Partial<AppSettings>) => ({
      ok: true as const,
      data: { settings: { ...DEFAULT_APP_SETTINGS, recentVaults: [], ...patch } }
    })),
    ...overrides
  }

  const api = {
    backup: {
      list: mocks.list,
      create: mocks.create,
      verify: mocks.verify,
      restore: mocks.restore
    },
    settings: {
      update: mocks.updateSettings
    }
  }
  Object.defineProperty(window, 'workbench', {
    configurable: true,
    writable: true,
    value: api as unknown as WorkbenchApi
  })
  return mocks
}

function renderPage() {
  return render(
    <AntdApp>
      <MemoryRouter>
        <BackupPage />
      </MemoryRouter>
    </AntdApp>
  )
}

async function openModal(): Promise<HTMLElement> {
  return waitFor(() => {
    const root = document.querySelector('.ant-modal-content')
    if (!root) throw new Error('modal not rendered')
    return root as HTMLElement
  })
}

beforeEach(() => {
  useVaultStore.getState().clear()
  useSettingsStore.getState().apply({ ...DEFAULT_APP_SETTINGS, recentVaults: [] })
})

afterEach(() => {
  useVaultStore.getState().clear()
  useSettingsStore.getState().reset()
})

describe('BackupPage', () => {
  it('没有备份时展示空状态', async () => {
    installApi()
    renderPage()

    expect(await screen.findByText('还没有备份')).toBeInTheDocument()
  })

  it('列表展示备份时间、大小与未校验状态', async () => {
    installApi({ list: vi.fn(async () => listResult([NEW_BACKUP, OLD_BACKUP])) })
    const { container } = renderPage()

    await screen.findByText(/2048|2\.0 KB/)
    const times = Array.from(container.querySelectorAll('.backup-row-main strong')).map(
      (node) => node.textContent
    )
    expect(times).toHaveLength(2)
    expect(times[0]).not.toBe(times[1])
    expect(container.querySelectorAll('.backup-row')).toHaveLength(2)
    expect(screen.getAllByText('未校验')).toHaveLength(2)
    expect(screen.getAllByText(/KB/)).toHaveLength(2)
  })

  it('立即备份调用 IPC 并刷新列表', async () => {
    const mocks = installApi({
      list: vi
        .fn()
        .mockResolvedValueOnce(listResult([]))
        .mockResolvedValueOnce(listResult([NEW_BACKUP]))
    })
    renderPage()

    await screen.findByText('还没有备份')
    fireEvent.click(screen.getAllByRole('button', { name: /立即备份/ })[0])

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2))
    await screen.findByText(/2026/)
  })

  it('验证成功展示备份统计并标记已通过', async () => {
    const mocks = installApi({ list: vi.fn(async () => listResult([NEW_BACKUP])) })
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: /验证 .* 的备份/ }))
    const modal = await openModal()
    fireEvent.change(within(modal).getByLabelText('备份密码'), {
      target: { value: 'master-password' }
    })
    fireEvent.click(within(modal).getByRole('button', { name: /验\s*证/ }))

    await waitFor(() =>
      expect(mocks.verify).toHaveBeenCalledWith({
        path: NEW_BACKUP.path,
        password: 'master-password'
      })
    )
    expect(await screen.findByText(/3 条凭据 · 5 个账号项 · 1 张图片/)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('已通过')).toBeInTheDocument())
  })

  it('验证失败展示错误并标记校验失败', async () => {
    installApi({
      list: vi.fn(async () => listResult([NEW_BACKUP])),
      verify: vi.fn(async (): Promise<Result<BackupVerifyResult>> => ({
        ok: false,
        error: { code: 'E_BAD_PASSWORD_OR_CORRUPT', message: '密码错误或文件已损坏' }
      }))
    })
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: /验证 .* 的备份/ }))
    const modal = await openModal()
    fireEvent.change(within(modal).getByLabelText('备份密码'), {
      target: { value: 'wrong-password' }
    })
    fireEvent.click(within(modal).getByRole('button', { name: /验\s*证/ }))

    expect(await screen.findByText('密码错误或文件已损坏')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('校验失败')).toBeInTheDocument())
  })

  it('恢复需要验证并二次确认，取消不改动数据', async () => {
    const mocks = installApi({ list: vi.fn(async () => listResult([NEW_BACKUP])) })
    const payload = makePayload()
    useVaultStore.getState().setPayload(payload)
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: /恢复 .* 的备份/ }))
    const modal = await openModal()
    fireEvent.change(within(modal).getByLabelText('恢复密码'), {
      target: { value: 'master-password' }
    })
    fireEvent.click(within(modal).getByRole('button', { name: /验证备份/ }))

    expect(await screen.findByText(/恢复会覆盖当前密码库/)).toBeInTheDocument()

    fireEvent.click(within(modal).getByRole('button', { name: /取\s*消/ }))
    // antd 关闭动画在 jsdom 里不会结束，改为重新打开弹窗验证状态已复位。
    fireEvent.click(await screen.findByRole('button', { name: /恢复 .* 的备份/ }))
    await waitFor(() => expect(screen.queryByText(/恢复会覆盖当前密码库/)).toBeNull())
    expect(await screen.findByLabelText('恢复密码')).toBeInTheDocument()
    expect(mocks.restore).not.toHaveBeenCalled()
    expect(useVaultStore.getState().payload).toBe(payload)
  })

  it('确认恢复后写入恢复结果并刷新列表', async () => {
    const mocks = installApi({
      list: vi
        .fn()
        .mockResolvedValueOnce(listResult([NEW_BACKUP]))
        .mockResolvedValueOnce(listResult([NEW_BACKUP]))
    })
    const payload = makePayload()
    useVaultStore.getState().setPayload(payload)
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: /恢复 .* 的备份/ }))
    const modal = await openModal()
    fireEvent.change(within(modal).getByLabelText('恢复密码'), {
      target: { value: 'master-password' }
    })
    fireEvent.click(within(modal).getByRole('button', { name: /验证备份/ }))
    await screen.findByText(/恢复会覆盖当前密码库/)

    fireEvent.click(within(modal).getByRole('button', { name: /确认恢复/ }))

    await waitFor(() =>
      expect(mocks.restore).toHaveBeenCalledWith({
        path: NEW_BACKUP.path,
        password: 'master-password'
      })
    )
    await waitFor(() => expect(useVaultStore.getState().payload).not.toBe(payload))
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2))
  })

  it('列表不展示任何凭据秘密', async () => {
    installApi({ list: vi.fn(async () => listResult([NEW_BACKUP])) })
    const payload = makePayload()
    payload.credentials = [
      {
        id: 'c1',
        name: '示例凭据',
        type: 'website',
        url: 'https://example.test',
        typeFields: {},
        imageId: null,
        tagIds: [],
        notes: '',
        favorite: false,
        pinned: false,
        items: [
          {
            passwordHistory: [],
            id: 'i1',
            name: '主号',
            username: 'user@example.test',
            password: 'top-secret-value',
            notes: '',
            isDefault: true,
            createdAt: NOW,
            updatedAt: NOW
          }
        ],
        createdAt: NOW,
        updatedAt: NOW,
        lastUsedAt: null
      }
    ]
    useVaultStore.getState().setPayload(payload)
    const { container } = renderPage()

    await screen.findByText(/2048|2\.0 KB/)
    expect(container.textContent).not.toContain('top-secret-value')
    expect(container.textContent).not.toContain('user@example.test')
  })

  it('自动备份开启时展示说明文案与触发规则', async () => {
    installApi()
    renderPage()

    expect(
      await screen.findByText(/自动备份已开启：保存密码库后自动生成一份备份/)
    ).toBeInTheDocument()
    expect(
      await screen.findByText(/触发规则：每次保存后延迟 5 分钟生成备份，连续保存会重新计时。/)
    ).toBeInTheDocument()
    expect(screen.getByText(/当前没有排队中的自动备份/)).toBeInTheDocument()
  })

  it('有排队中的备份时展示下次备份时间', async () => {
    installApi({ list: vi.fn(async () => listResult([], NEXT_RUN_AT)) })
    renderPage()

    const expected = new Date(NEXT_RUN_AT).toLocaleString('zh-CN', { hour12: false })
    expect(await screen.findByText(new RegExp(`下次备份：${expected}`))).toBeInTheDocument()
  })

  it('自动备份关闭时说明已关闭，且不展示触发规则与下次备份时间', async () => {
    installApi({ list: vi.fn(async () => listResult([], NEXT_RUN_AT)) })
    useSettingsStore
      .getState()
      .apply({ ...DEFAULT_APP_SETTINGS, recentVaults: [], autoBackupEnabled: false })
    renderPage()

    expect(await screen.findByText(/自动备份已关闭/)).toBeInTheDocument()
    expect(screen.queryByText(/触发规则/)).toBeNull()
    expect(screen.queryByText(/下次备份/)).toBeNull()
  })

  it('关闭自动备份开关会写入设置并刷新列表', async () => {
    const mocks = installApi()
    renderPage()

    await screen.findByText('还没有备份')
    fireEvent.click(screen.getByRole('switch', { name: '自动备份' }))

    await waitFor(() =>
      expect(mocks.updateSettings).toHaveBeenCalledWith({ autoBackupEnabled: false })
    )
    expect(await screen.findByText(/自动备份已关闭/)).toBeInTheDocument()
    expect(screen.queryByText(/触发规则/)).toBeNull()
    expect(useSettingsStore.getState().settings.autoBackupEnabled).toBe(false)
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2))
  })

  it('开关保存失败时提示错误且不改变开关状态', async () => {
    installApi({
      updateSettings: vi.fn(async () => ({
        ok: false as const,
        error: { code: 'E_SAVE_FAILED' as const, message: '设置保存失败' }
      }))
    })
    renderPage()

    await screen.findByText('还没有备份')
    fireEvent.click(screen.getByRole('switch', { name: '自动备份' }))

    expect(await screen.findByText('设置保存失败')).toBeInTheDocument()
    expect(useSettingsStore.getState().settings.autoBackupEnabled).toBe(true)
    expect(screen.getByRole('switch', { name: '自动备份' })).toHaveAttribute('aria-checked', 'true')
  })

  it('窗口重新获得焦点时刷新列表', async () => {
    const mocks = installApi()
    renderPage()

    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(1))
    fireEvent.focus(window)

    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2))
  })

  it('每份备份展示与当前密码库的关系标注', async () => {
    const backups: BackupInfo[] = [
      { ...NEW_BACKUP, path: 'C:/vaults/.backup-20261224100000000.vault', relation: 'identical' },
      { ...NEW_BACKUP, path: 'C:/vaults/.backup-20261224100000001.vault', relation: 'changed' },
      { ...NEW_BACKUP, path: 'C:/vaults/.backup-20261224100000002.vault', relation: 'foreign' },
      { ...NEW_BACKUP, path: 'C:/vaults/.backup-20261224100000003.vault', relation: 'unknown' }
    ]
    installApi({ list: vi.fn(async () => listResult(backups)) })
    renderPage()

    expect(await screen.findByText('与当前库一致')).toBeInTheDocument()
    expect(screen.getByText('备份后有修改')).toBeInTheDocument()
    expect(screen.getByText('非当前库备份')).toBeInTheDocument()
    expect(screen.getByText('无法比较')).toBeInTheDocument()
    expect(
      screen.getByText(/关系标注按备份文件与当前密码库文件逐字节比较得出，不需要输入主密码/)
    ).toBeInTheDocument()
  })
})
