// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Credential, VaultPayload } from '@shared/types/vault'
import type { WorkbenchApi } from '@shared/types/ipc'
import { ImportPanel } from '../../../renderer/src/components/transfer/ImportPanel'
import { useVaultStore } from '../../../renderer/src/stores/vault-store'

const NOW = '2026-12-19T00:00:00.000Z'

function credential(overrides: Partial<Credential> = {}): Credential {
  return {
    id: 'cred-current',
    name: '示例站点',
    type: 'website',
    url: 'https://example.test/login',
    typeFields: {},
    imageId: null,
    categoryId: null,
    tagIds: [],
    notes: '',
    favorite: false,
    pinned: false,
    items: [
      {
        passwordHistory: [],
        id: 'item-current',
        name: '主号',
        username: 'user@example.test',
        password: 'current-secret',
        notes: '',
        isDefault: true,
        createdAt: NOW,
        updatedAt: NOW
      }
    ],
    createdAt: NOW,
    updatedAt: NOW,
    lastUsedAt: null,
    ...overrides
  }
}

function payload(overrides: Partial<VaultPayload['vault']> = {}, credentials: Credential[] = []) {
  return {
    schemaVersion: 4 as const,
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
    credentials,
    trash: []
  } satisfies VaultPayload
}

function statsFor(value: VaultPayload) {
  return {
    credentials: value.credentials.length,
    items: value.credentials.reduce((total, entry) => total + entry.items.length, 0),
    images: Object.keys(value.images).length
  }
}

function installApi(decrypted: VaultPayload, overrides: Record<string, unknown> = {}) {
  const api = {
    dialog: {
      pickImportFile: vi.fn(async () => ({
        ok: true as const,
        data: { path: 'C:/backup/x.vault' }
      }))
    },
    vault: {
      decryptImport: vi.fn(async () => ({
        ok: true as const,
        data: { payload: decrypted, stats: statsFor(decrypted) }
      })),
      createSafetyBackup: vi.fn(async () => ({
        ok: true as const,
        data: { path: 'C:/vault/x.pre-import.vault' }
      })),
      save: vi.fn(async (input: { payload: VaultPayload }) => ({
        ok: true as const,
        data: { savedAt: NOW, revision: input.payload.vault.revision }
      })),
      ...((overrides.vault as object) ?? {})
    },
    ...Object.fromEntries(Object.entries(overrides).filter(([key]) => key !== 'vault'))
  }
  Object.defineProperty(window, 'workbench', {
    configurable: true,
    writable: true,
    value: api as unknown as WorkbenchApi
  })
  return api
}

async function decryptFile(): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: /选择导入文件/ }))
  await screen.findByText('C:/backup/x.vault')
  fireEvent.change(screen.getByLabelText('导入文件密码'), {
    target: { value: 'import-password' }
  })
  fireEvent.click(screen.getByRole('button', { name: /解密并预览/ }))
  await screen.findByText('导入文件摘要')
}

beforeEach(() => {
  useVaultStore.getState().clear()
  useVaultStore.getState().setPayload(payload({}, [credential()]))
})

afterEach(() => {
  useVaultStore.getState().clear()
})

describe('ImportPanel', () => {
  it('覆盖导入保留当前 vaultId 与名称选择，并展示统计', async () => {
    const incoming = payload({ id: 'vault-import', name: '导入库' }, [
      credential({ id: 'cred-import', name: '导入站点' })
    ])
    const api = installApi(incoming)
    render(<ImportPanel />)

    await decryptFile()
    expect(screen.getByText('凭据 1 条 · 账号项 1 个 · 图片 0 张')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('checkbox', { name: /保留当前密码库名称/ }))
    fireEvent.click(screen.getByText('应用导入'))

    const result = await screen.findByTestId('import-result')
    expect(result.textContent).toContain('新增 1 条')
    expect(api.vault.createSafetyBackup).toHaveBeenCalledTimes(1)

    const saved = vi.mocked(api.vault.save).mock.calls[0][0] as { payload: VaultPayload }
    expect(saved.payload.vault.id).toBe('vault-current')
    expect(saved.payload.vault.name).toBe('当前密码库')
    expect(saved.payload.credentials.map((entry) => entry.id)).toEqual(['cred-import'])
    expect(useVaultStore.getState().payload?.credentials[0].id).toBe('cred-import')
    expect(document.body.textContent).not.toContain('current-secret')
  })

  it('合并冲突使用“全部使用导入”后保留当前 ID 并更新账号密码', async () => {
    const incoming = payload({ id: 'vault-import', name: '导入库' }, [
      credential({
        id: 'cred-import',
        name: '示例站点（新）',
        items: [
          {
            passwordHistory: [],
            id: 'item-import',
            name: '主号',
            username: 'USER@example.test',
            password: 'imported-secret',
            notes: '',
            isDefault: true,
            createdAt: NOW,
            updatedAt: NOW
          }
        ]
      }),
      credential({
        id: 'cred-new',
        name: '新站点',
        url: 'https://new.example.test/',
        items: []
      })
    ])
    const api = installApi(incoming)
    render(<ImportPanel />)

    await decryptFile()
    fireEvent.click(screen.getByRole('radio', { name: '合并到当前密码库' }))
    expect(await screen.findByTestId('import-conflicts')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '全部使用导入' }))
    fireEvent.click(screen.getByText('应用导入'))

    const result = await screen.findByTestId('import-result')
    expect(result.textContent).toContain('覆盖 1 条')
    expect(result.textContent).toContain('新增 1 条')

    const saved = vi.mocked(api.vault.save).mock.calls[0][0] as { payload: VaultPayload }
    const merged = saved.payload.credentials.find((entry) => entry.id === 'cred-current')
    expect(merged?.name).toBe('示例站点（新）')
    expect(merged?.items[0].password).toBe('imported-secret')
    expect(saved.payload.credentials).toHaveLength(2)
    expect(document.body.textContent).not.toContain('imported-secret')
  })

  it('同源备份选择合并时阻断，不创建备份也不保存', async () => {
    const incoming = payload({}, [credential({ id: 'cred-import' })])
    const api = installApi(incoming)
    render(<ImportPanel />)

    await decryptFile()
    fireEvent.click(screen.getByRole('radio', { name: '合并到当前密码库' }))
    expect(await screen.findByTestId('import-same-vault')).toHaveTextContent(
      '这是当前密码库自身的备份，建议使用覆盖'
    )

    fireEvent.click(screen.getByText('应用导入'))
    expect(api.vault.createSafetyBackup).not.toHaveBeenCalled()
    expect(api.vault.save).not.toHaveBeenCalled()
  })

  it('同源备份覆盖需要额外确认', async () => {
    const incoming = payload({}, [credential({ id: 'cred-import' })])
    const api = installApi(incoming)
    render(<ImportPanel />)

    await decryptFile()
    fireEvent.click(screen.getByText('应用导入'))
    await screen.findByText('这是当前密码库自身的备份，请确认后再覆盖')
    expect(api.vault.createSafetyBackup).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('checkbox', { name: /仍要覆盖/ }))
    fireEvent.click(screen.getByText('应用导入'))
    await screen.findByTestId('import-result')
    expect(api.vault.save).toHaveBeenCalledTimes(1)
  })

  it('导入前备份失败时中止且不保存', async () => {
    const incoming = payload({ id: 'vault-import', name: '导入库' }, [
      credential({ id: 'cred-import' })
    ])
    const api = installApi(incoming, {
      vault: {
        createSafetyBackup: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'E_SAVE_FAILED', message: '保存失败' }
        }))
      }
    })
    render(<ImportPanel />)

    await decryptFile()
    fireEvent.click(screen.getByText('应用导入'))

    await screen.findByText('导入前备份失败，已取消导入：保存失败')
    expect(api.vault.save).not.toHaveBeenCalled()
    expect(useVaultStore.getState().payload?.vault.id).toBe('vault-current')
  })
})
