// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VaultPayload } from '@shared/types/vault'
import type { WorkbenchApi } from '@shared/types/ipc'
import { ExportPanel } from '../../../renderer/src/components/transfer/ExportPanel'
import { useVaultStore } from '../../../renderer/src/stores/vault-store'

const NOW = '2026-12-19T00:00:00.000Z'

function makePayload(): VaultPayload {
  return {
    trash: [],
    schemaVersion: 5,
    vault: {
      id: '0f6c2c3e-8a1b-4c9e-9f7a-2b1d3e4f5a6b',
      name: '导出测试库',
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

function installApi(overrides: Record<string, unknown> = {}) {
  const api = {
    dialog: {
      pickExportPath: vi.fn(async () => ({
        ok: true as const,
        data: { path: 'C:/backup/x.vault' }
      }))
    },
    vault: {
      exportVault: vi.fn(async () => ({
        ok: true as const,
        data: { exportedAt: '2026-12-19T01:02:03.000Z' }
      })),
      save: vi.fn(async () => ({ ok: true as const, data: { savedAt: NOW, revision: 2 } }))
    },
    ...overrides
  }
  Object.defineProperty(window, 'workbench', {
    configurable: true,
    writable: true,
    value: api as unknown as WorkbenchApi
  })
  return api
}

beforeEach(() => {
  useVaultStore.getState().clear()
  useVaultStore.getState().setPayload(makePayload())
})

afterEach(() => {
  useVaultStore.getState().clear()
})

describe('ExportPanel', () => {
  it('导出默认文件名使用当前密码库名称', async () => {
    const api = installApi()
    await useVaultStore.getState().renameVault('工作密码库')
    render(<ExportPanel />)

    fireEvent.click(screen.getByRole('button', { name: /选择保存位置/ }))
    await waitFor(() =>
      expect(api.dialog.pickExportPath).toHaveBeenCalledWith({ defaultName: '工作密码库' })
    )
  })

  it('自定义密码导出成功后更新 lastExportedAt', async () => {
    const api = installApi()
    render(<ExportPanel />)

    fireEvent.click(screen.getByRole('button', { name: /选择保存位置/ }))
    await waitFor(() => expect(api.dialog.pickExportPath).toHaveBeenCalled())

    fireEvent.change(screen.getByLabelText('导出密码'), { target: { value: 'export-pass-123' } })
    fireEvent.change(screen.getByLabelText('确认导出密码'), {
      target: { value: 'export-pass-123' }
    })
    fireEvent.click(screen.getByRole('button', { name: '开始导出' }))

    await screen.findByText('导出成功')
    expect(api.vault.exportVault).toHaveBeenCalledWith(
      expect.objectContaining({
        targetPath: 'C:/backup/x.vault',
        exportPassword: 'export-pass-123',
        passwordMode: 'custom',
        payload: expect.objectContaining({ schemaVersion: 5 })
      })
    )
    expect(useVaultStore.getState().payload?.vault.lastExportedAt).toBe('2026-12-19T01:02:03.000Z')
  })

  it('自定义密码过短或两次不一致时拒绝导出', async () => {
    const api = installApi()
    render(<ExportPanel />)

    fireEvent.click(screen.getByRole('button', { name: /选择保存位置/ }))
    await waitFor(() => expect(api.dialog.pickExportPath).toHaveBeenCalled())

    fireEvent.change(screen.getByLabelText('导出密码'), { target: { value: 'short' } })
    fireEvent.change(screen.getByLabelText('确认导出密码'), { target: { value: 'short' } })
    fireEvent.click(screen.getByRole('button', { name: '开始导出' }))
    await screen.findByText('导出密码至少需要 8 个字符')
    expect(api.vault.exportVault).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('导出密码'), { target: { value: 'long-enough-1' } })
    fireEvent.change(screen.getByLabelText('确认导出密码'), {
      target: { value: 'long-enough-2' }
    })
    fireEvent.click(screen.getByRole('button', { name: '开始导出' }))
    await screen.findByText('两次输入的导出密码不一致')
    expect(api.vault.exportVault).not.toHaveBeenCalled()
  })

  it('使用主密码模式透传 passwordMode 与重新输入的主密码', async () => {
    const api = installApi()
    render(<ExportPanel />)

    fireEvent.click(screen.getByRole('button', { name: /选择保存位置/ }))
    await waitFor(() => expect(api.dialog.pickExportPath).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('radio', { name: '使用当前主密码' }))
    fireEvent.change(screen.getByLabelText('当前主密码'), {
      target: { value: 'master-password-123' }
    })
    fireEvent.click(screen.getByRole('button', { name: '开始导出' }))

    await screen.findByText('导出成功')
    expect(api.vault.exportVault).toHaveBeenCalledWith(
      expect.objectContaining({
        exportPassword: 'master-password-123',
        passwordMode: 'master'
      })
    )
  })

  it('取消选择保存位置后不导出', async () => {
    const api = installApi({
      dialog: { pickExportPath: vi.fn(async () => ({ ok: true as const, data: null })) }
    })
    render(<ExportPanel />)

    fireEvent.click(screen.getByRole('button', { name: /选择保存位置/ }))
    await waitFor(() => expect(api.dialog.pickExportPath).toHaveBeenCalled())
    fireEvent.change(screen.getByLabelText('导出密码'), {
      target: { value: 'export-pass-123' }
    })
    fireEvent.change(screen.getByLabelText('确认导出密码'), {
      target: { value: 'export-pass-123' }
    })
    fireEvent.click(screen.getByRole('button', { name: '开始导出' }))

    await screen.findByText('请先选择保存位置')
    expect(api.vault.exportVault).not.toHaveBeenCalled()
  })

  it('导出失败时显示错误且不更新 lastExportedAt', async () => {
    const api = installApi({
      vault: {
        exportVault: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'E_EXPORT_FAILED', message: '导出失败' }
        })),
        save: vi.fn(async () => ({ ok: true as const, data: { savedAt: NOW, revision: 2 } }))
      }
    })
    render(<ExportPanel />)

    fireEvent.click(screen.getByRole('button', { name: /选择保存位置/ }))
    await waitFor(() => expect(api.dialog.pickExportPath).toHaveBeenCalled())
    fireEvent.change(screen.getByLabelText('导出密码'), { target: { value: 'export-pass-123' } })
    fireEvent.change(screen.getByLabelText('确认导出密码'), {
      target: { value: 'export-pass-123' }
    })
    fireEvent.click(screen.getByRole('button', { name: '开始导出' }))

    await screen.findByText('导出失败')
    expect(useVaultStore.getState().payload?.vault.lastExportedAt).toBeNull()
  })
})
