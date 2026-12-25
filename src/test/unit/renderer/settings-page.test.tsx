// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '@shared/constants'
import type { Result } from '@shared/types/common'
import type { SaveVaultResult, SettingsResult, WorkbenchApi } from '@shared/types/ipc'
import type { ExtensionInfo, SaveVaultInput } from '@shared/types/ipc'
import type { AppSettings } from '@shared/types/settings'
import type { VaultPayload } from '@shared/types/vault'
import { VaultShell } from '../../../renderer/src/components/layout/VaultShell'
import { SettingsPage } from '../../../renderer/src/routes/SettingsPage'
import { useSessionStore } from '../../../renderer/src/stores/session-store'
import { useSettingsStore } from '../../../renderer/src/stores/settings-store'
import { useVaultStore, flushVaultSave } from '../../../renderer/src/stores/vault-store'

const NOW = '2026-12-19T00:00:00.000Z'

function makePayload(overrides: Partial<VaultPayload['vault']> = {}): VaultPayload {
  return {
    trash: [],
    schemaVersion: 4,
    vault: {
      id: 'vault-current',
      name: '当前密码库',
      createdAt: NOW,
      updatedAt: NOW,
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

function installApi(overrides: Record<string, unknown> = {}) {
  const api = {
    vault: {
      changePassword: vi.fn(async () => ({
        ok: true as const,
        data: { savedAt: '2026-12-19T01:00:00.000Z' }
      })),
      save: vi.fn(async (input: SaveVaultInput): Promise<Result<SaveVaultResult>> => ({
        ok: true as const,
        data: { savedAt: '2026-12-19T01:00:00.000Z', revision: input.payload.vault.revision }
      })),
      ...((overrides.vault as object) ?? {})
    },
    settings: {
      update: vi.fn(async (patch: Partial<AppSettings>): Promise<Result<SettingsResult>> => ({
        ok: true as const,
        data: {
          settings: { ...useSettingsStore.getState().settings, ...patch }
        }
      })),
      ...((overrides.settings as object) ?? {})
    },
    extension: {
      getInfo: vi.fn(async (): Promise<Result<ExtensionInfo>> => ({
        ok: true as const,
        data: {
          extensionDir: 'C:/repo/dist-extension',
          available: true,
          extensionId: 'mielldfebdgoddhhejpplibmmkooaink',
          version: '0.2.0',
          hostRegistered: { chrome: true, edge: false }
        }
      })),
      reveal: vi.fn(async (): Promise<Result<void>> => ({ ok: true as const, data: undefined })),
      ...((overrides.extension as object) ?? {})
    }
  }
  Object.defineProperty(window, 'workbench', {
    configurable: true,
    writable: true,
    value: api as unknown as WorkbenchApi
  })
  return api
}

function renderSettings() {
  render(
    <MemoryRouter initialEntries={['/vault/settings']}>
      <Routes>
        <Route element={<VaultShell />}>
          <Route path="/vault/settings" element={<SettingsPage />} />
        </Route>
        <Route path="/vault" element={<div>home-screen</div>} />
        <Route path="/locked" element={<div>locked-screen</div>} />
        <Route path="/welcome" element={<div>welcome-screen</div>} />
      </Routes>
    </MemoryRouter>
  )
}

async function chooseOption(label: string, option: string): Promise<void> {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: label }))
  const content = await screen.findByText(option, {
    selector: '.ant-select-item-option-content'
  })
  const optionElement = content.closest('.ant-select-item-option')
  if (!(optionElement instanceof HTMLElement)) throw new Error(`option not found: ${option}`)
  fireEvent.mouseDown(optionElement)
  fireEvent.click(optionElement)
}

beforeEach(() => {
  useSessionStore.getState().applySnapshot({
    status: 'unlocked',
    filePath: 'C:/vaults/test.vault',
    vaultName: '当前密码库'
  })
  useVaultStore.getState().setPayload(makePayload())
  useSettingsStore.getState().reset()
  useSettingsStore.getState().apply({ ...DEFAULT_APP_SETTINGS, recentVaults: [], theme: 'system' })
  useSettingsStore.setState({ appVersion: '0.2.0' })
})

afterEach(() => {
  useVaultStore.getState().clear()
})

describe('SettingsPage', () => {
  it('三个密码输入默认遮挡，并提供导入导出入口', async () => {
    installApi()
    renderSettings()

    expect(screen.getByLabelText('当前主密码')).toHaveAttribute('type', 'password')
    expect(screen.getByLabelText('新主密码')).toHaveAttribute('type', 'password')
    expect(screen.getByLabelText('确认新主密码')).toHaveAttribute('type', 'password')

    fireEvent.click(screen.getByRole('button', { name: /打开导入导出/ }))
    expect(await screen.findByRole('dialog')).toHaveTextContent('导入导出')
  })

  it('修改主密码成功后提示并清空输入', async () => {
    const api = installApi()
    renderSettings()

    fireEvent.change(screen.getByLabelText('当前主密码'), {
      target: { value: 'old-password-123' }
    })
    fireEvent.change(screen.getByLabelText('新主密码'), {
      target: { value: 'new-password-456' }
    })
    fireEvent.change(screen.getByLabelText('确认新主密码'), {
      target: { value: 'new-password-456' }
    })
    fireEvent.click(screen.getByRole('button', { name: '修改主密码' }))

    await screen.findByText('主密码已更新')
    expect(api.vault.changePassword).toHaveBeenCalledWith({
      oldPassword: 'old-password-123',
      newPassword: 'new-password-456'
    })
    expect(screen.getByLabelText('当前主密码')).toHaveValue('')
    expect(screen.getByLabelText('新主密码')).toHaveValue('')
  })

  it('旧密码错误时展示固定错误且不改变 payload', async () => {
    installApi({
      vault: {
        changePassword: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'E_BAD_PASSWORD_OR_CORRUPT', message: '密码错误或文件已损坏' }
        }))
      }
    })
    const before = useVaultStore.getState().payload
    renderSettings()

    fireEvent.change(screen.getByLabelText('当前主密码'), {
      target: { value: 'wrong-password' }
    })
    fireEvent.change(screen.getByLabelText('新主密码'), {
      target: { value: 'new-password-456' }
    })
    fireEvent.change(screen.getByLabelText('确认新主密码'), {
      target: { value: 'new-password-456' }
    })
    fireEvent.click(screen.getByRole('button', { name: '修改主密码' }))

    await screen.findByText('密码错误或文件已损坏')
    expect(useVaultStore.getState().payload).toBe(before)
  })

  it('两次新密码不一致时本地拒绝', async () => {
    const api = installApi()
    renderSettings()

    fireEvent.change(screen.getByLabelText('当前主密码'), {
      target: { value: 'old-password-123' }
    })
    fireEvent.change(screen.getByLabelText('新主密码'), {
      target: { value: 'new-password-456' }
    })
    fireEvent.change(screen.getByLabelText('确认新主密码'), {
      target: { value: 'different-password' }
    })
    fireEvent.click(screen.getByRole('button', { name: '修改主密码' }))

    await screen.findByText('两次输入的新密码不一致')
    expect(api.vault.changePassword).not.toHaveBeenCalled()
  })

  it('锁定态跳转到锁定页且不显示导入导出入口', async () => {
    installApi()
    useSessionStore.getState().markLocked('manual')
    renderSettings()

    await screen.findByText('locked-screen')
    expect(screen.queryByRole('button', { name: /打开导入导出/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: '自动锁定' })).not.toBeInTheDocument()
  })

  it('密码库安全设置展示当前时长并可保存新值', async () => {
    const api = installApi()
    renderSettings()

    expect(screen.getByRole('combobox', { name: '自动锁定' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: '剪贴板自动清除' })).toBeInTheDocument()
    expect(screen.getByText('15 分钟')).toBeInTheDocument()
    expect(screen.getByText('30 秒')).toBeInTheDocument()

    await chooseOption('自动锁定', '5 分钟')

    await waitFor(() =>
      expect(useVaultStore.getState().payload?.vault.settings.autoLockMinutes).toBe(5)
    )
    await flushVaultSave()

    expect(api.vault.save).toHaveBeenCalled()
    const saved = api.vault.save.mock.calls.at(-1)?.[0]
    expect(saved?.payload.vault.settings.autoLockMinutes).toBe(5)
  })

  it('选择从不自动锁定与从不自动清除时显示风险提示', async () => {
    installApi()
    renderSettings()

    await chooseOption('自动锁定', '从不自动锁定')
    expect(await screen.findByText(/关闭自动锁定后/)).toBeInTheDocument()

    await chooseOption('剪贴板自动清除', '从不自动清除')
    expect(await screen.findByText(/关闭剪贴板自动清除后/)).toBeInTheDocument()
  })

  it('应用设置展示主题与两个开关', () => {
    installApi()
    renderSettings()

    expect(screen.getByRole('radio', { name: '浅色' })).not.toBeChecked()
    expect(screen.getByRole('radio', { name: '跟随系统' })).toBeChecked()
    expect(screen.getByRole('switch', { name: '启动时打开上次密码库' })).toBeChecked()
    expect(screen.getByRole('switch', { name: '显示备份提醒' })).toBeChecked()
  })

  it('切换主题立即保存并在成功后更新界面', async () => {
    const api = installApi()
    renderSettings()

    fireEvent.click(screen.getByRole('radio', { name: '浅色' }))

    await waitFor(() => expect(api.settings.update).toHaveBeenCalledWith({ theme: 'light' }))
    await waitFor(() => expect(screen.getByRole('radio', { name: '浅色' })).toBeChecked())
    expect(await screen.findByText('设置已保存')).toBeInTheDocument()
  })

  it('启动打开与备份提醒开关立即保存', async () => {
    const api = installApi()
    renderSettings()

    fireEvent.click(screen.getByRole('switch', { name: '启动时打开上次密码库' }))
    await waitFor(() =>
      expect(api.settings.update).toHaveBeenCalledWith({ openLastVaultOnStart: false })
    )

    fireEvent.click(screen.getByRole('switch', { name: '显示备份提醒' }))
    await waitFor(() =>
      expect(api.settings.update).toHaveBeenCalledWith({ backupReminderEnabled: false })
    )
  })

  it('保存失败时保留旧设置并提示错误', async () => {
    const api = installApi({
      settings: {
        update: vi.fn(async (): Promise<Result<SettingsResult>> => ({
          ok: false as const,
          error: { code: 'E_SAVE_FAILED', message: '设置保存失败' }
        }))
      }
    })
    renderSettings()

    fireEvent.click(screen.getByRole('radio', { name: '浅色' }))

    await screen.findByText('设置保存失败')
    expect(api.settings.update).toHaveBeenCalledWith({ theme: 'light' })
    expect(screen.getByRole('radio', { name: '跟随系统' })).toBeChecked()
  })

  it('从未导出时展示从未导出与未备份状态', () => {
    installApi()
    renderSettings()

    expect(screen.getByText('备份状态')).toBeInTheDocument()
    expect(screen.getByText('从未导出')).toBeInTheDocument()
    expect(screen.getByText('存在未备份修改')).toBeInTheDocument()
  })

  it('最近导出晚于修改时展示已导出状态与本地时间', () => {
    installApi()
    const updatedAt = '2026-12-17T08:30:00.000Z'
    const lastExportedAt = '2026-12-18T09:00:00.000Z'
    useVaultStore.getState().setPayload(makePayload({ updatedAt, lastExportedAt }))
    renderSettings()

    expect(screen.getByText('当前修改已导出')).toBeInTheDocument()
    expect(screen.queryByText('存在未备份修改')).not.toBeInTheDocument()
    const expectedUpdate = new Date(updatedAt).toLocaleString('zh-CN', { hour12: false })
    const expectedExport = new Date(lastExportedAt).toLocaleString('zh-CN', { hour12: false })
    expect(screen.getByText(expectedUpdate)).toBeInTheDocument()
    expect(screen.getByText(expectedExport)).toBeInTheDocument()
  })

  it('展示浏览器扩展安装引导与扩展目录', async () => {
    const api = installApi()
    renderSettings()

    expect(await screen.findByText('浏览器扩展')).toBeInTheDocument()
    expect(await screen.findByText('C:/repo/dist-extension')).toBeInTheDocument()
    expect(api.extension.getInfo).toHaveBeenCalled()
  })

  it('关于卡片展示应用版本、扩展版本与一致性', async () => {
    installApi()
    renderSettings()

    expect(await screen.findByText('关于')).toBeInTheDocument()
    expect(await screen.findByTestId('about-app-version')).toHaveTextContent('0.2.0')
    expect(await screen.findByTestId('about-extension-version')).toHaveTextContent('0.2.0')
    expect(await screen.findByTestId('about-version-status')).toHaveTextContent('一致')
  })
})
