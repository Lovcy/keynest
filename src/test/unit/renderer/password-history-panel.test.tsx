// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { App as AntdApp } from 'antd'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Credential, CredentialItem, VaultPayload } from '@shared/types/vault'
import {
  PasswordHistoryPanel,
  formatHistoryTime
} from '../../../renderer/src/components/credentials/PasswordHistoryPanel'
import { useVaultStore } from '../../../renderer/src/stores/vault-store'

const NOW = '2026-12-24T00:00:00.000Z'
const CHANGED_AT = '2026-12-20T10:30:00.000Z'

function item(overrides: Partial<CredentialItem> = {}): CredentialItem {
  return {
    passwordHistory: [],
    id: 'i1',
    name: '主号',
    username: 'user@example.test',
    password: 'current-secret',
    notes: '',
    isDefault: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides
  }
}

function credential(overrides: Partial<Credential> = {}): Credential {
  return {
    id: 'c1',
    name: '示例凭据',
    type: 'website',
    url: 'https://example.test',
    typeFields: {},
    imageId: null,
    categoryId: null,
    tagIds: [],
    notes: '',
    favorite: false,
    pinned: false,
    items: [item()],
    createdAt: NOW,
    updatedAt: NOW,
    lastUsedAt: null,
    ...overrides
  }
}

function payload(credentialOverrides: Partial<Credential> = {}): VaultPayload {
  return {
    trash: [],
    schemaVersion: 4,
    vault: {
      id: 'vault-1',
      name: '测试密码库',
      createdAt: NOW,
      updatedAt: NOW,
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    categories: [],
    tags: [],
    images: {},
    credentials: [credential(credentialOverrides)]
  }
}

function installMockApi() {
  const copy = vi.fn(async () => ({ ok: true as const, data: { clearAt: null } }))
  ;(window as unknown as { workbench: unknown }).workbench = {
    clipboard: { copy }
  }
  return { copy }
}

function renderPanel(itemOverrides: Partial<CredentialItem> = {}) {
  return render(
    <AntdApp>
      <PasswordHistoryPanel credentialId="c1" item={item(itemOverrides)} itemName="主号" />
    </AntdApp>
  )
}

function historyRows(container: HTMLElement): NodeListOf<HTMLElement> {
  return container.querySelectorAll('.password-history-row')
}

beforeEach(() => {
  useVaultStore.getState().clear()
})

afterEach(() => {
  useVaultStore.getState().clear()
  delete (window as unknown as { workbench?: unknown }).workbench
})

describe('PasswordHistoryPanel', () => {
  it('没有历史时不渲染', () => {
    installMockApi()
    const { container } = renderPanel()
    expect(container.querySelector('.password-history')).toBeNull()
  })

  it('按时间倒序展示本地时间与明文密码', () => {
    installMockApi()
    const { container } = renderPanel({
      passwordHistory: [
        { id: 'e1', value: 'newest-old', changedAt: CHANGED_AT },
        { id: 'e2', value: 'oldest-old', changedAt: NOW }
      ]
    })

    expect(screen.getByText('历史密码（2）')).toBeInTheDocument()
    expect(screen.getByText('newest-old')).toBeInTheDocument()
    expect(screen.getByText('oldest-old')).toBeInTheDocument()
    expect(screen.getByText(formatHistoryTime(CHANGED_AT))).toBeInTheDocument()
    const values = Array.from(container.querySelectorAll('.password-history-value')).map(
      (node) => node.textContent
    )
    expect(values).toEqual(['newest-old', 'oldest-old'])
  })

  it('复制走剪贴板通道且反馈不含原文', async () => {
    const { copy } = installMockApi()
    renderPanel({
      passwordHistory: [{ id: 'e1', value: 'old-secret-value', changedAt: CHANGED_AT }]
    })

    fireEvent.click(screen.getByRole('button', { name: '复制历史密码 1' }))

    await waitFor(() =>
      expect(copy).toHaveBeenCalledWith({ value: 'old-secret-value', kind: 'password' })
    )
    const feedback = await screen.findByText(/历史密码已复制/)
    expect(feedback.textContent).not.toContain('old-secret-value')
  })

  it('恢复前二次确认，取消不改数据', async () => {
    installMockApi()
    useVaultStore.getState().setPayload(payload())
    renderPanel({
      passwordHistory: [{ id: 'e1', value: 'old-secret-value', changedAt: CHANGED_AT }]
    })

    fireEvent.click(screen.getByRole('button', { name: '恢复历史密码 1' }))

    const confirmRoot = await waitFor(() => {
      const root = document.querySelector('.ant-modal-confirm')
      if (!root) throw new Error('confirm not rendered')
      return root as HTMLElement
    })
    fireEvent.click(within(confirmRoot).getByRole('button', { name: /取\s*消/ }))

    expect(useVaultStore.getState().payload?.credentials[0].items[0].password).toBe(
      'current-secret'
    )
    expect(useVaultStore.getState().payload?.credentials[0].items[0].passwordHistory).toEqual([])
  })

  it('确认恢复后调用 store 更新当前密码与历史', async () => {
    installMockApi()
    useVaultStore.getState().setPayload(
      payload({
        items: [
          item({
            passwordHistory: [{ id: 'e1', value: 'old-secret-value', changedAt: CHANGED_AT }]
          })
        ]
      })
    )
    renderPanel({
      passwordHistory: [{ id: 'e1', value: 'old-secret-value', changedAt: CHANGED_AT }]
    })

    fireEvent.click(screen.getByRole('button', { name: '恢复历史密码 1' }))

    const confirmRoot = await waitFor(() => {
      const root = document.querySelector('.ant-modal-confirm')
      if (!root) throw new Error('confirm not rendered')
      return root as HTMLElement
    })
    fireEvent.click(within(confirmRoot).getByRole('button', { name: /恢\s*复/ }))

    await waitFor(() =>
      expect(useVaultStore.getState().payload?.credentials[0].items[0].password).toBe(
        'old-secret-value'
      )
    )
    const saved = useVaultStore.getState().payload?.credentials[0].items[0]
    expect(saved?.passwordHistory.map((entry) => entry.value)).toEqual(['current-secret'])
  })

  it('超过 5 条时折叠，展开后展示全部', () => {
    installMockApi()
    const entries = Array.from({ length: 7 }, (_, index) => ({
      id: `e${index}`,
      value: `old-${index}`,
      changedAt: CHANGED_AT
    }))
    const { container } = renderPanel({ passwordHistory: entries })

    expect(historyRows(container)).toHaveLength(5)
    expect(screen.queryByText('old-6')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '展开全部（7）' }))

    expect(historyRows(container)).toHaveLength(7)
    expect(screen.getByText('old-6')).toBeInTheDocument()
  })
})
