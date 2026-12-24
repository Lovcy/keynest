// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { App as AntdApp } from 'antd'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Credential, VaultPayload } from '@shared/types/vault'
import { TrashPage } from '../../../renderer/src/routes/TrashPage'
import { useVaultStore } from '../../../renderer/src/stores/vault-store'

const NOW = '2026-12-24T00:00:00.000Z'
const OLDER = '2026-12-20T00:00:00.000Z'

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
    lastUsedAt: null,
    ...overrides
  }
}

function payload(trash: VaultPayload['trash']): VaultPayload {
  return {
    trash,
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
    credentials: []
  }
}

function renderPage() {
  return render(
    <AntdApp>
      <MemoryRouter>
        <TrashPage />
      </MemoryRouter>
    </AntdApp>
  )
}

async function confirmDialog(): Promise<HTMLElement> {
  return waitFor(() => {
    const root = document.querySelector('.ant-modal-confirm')
    if (!root) throw new Error('confirm not rendered')
    return root as HTMLElement
  })
}

beforeEach(() => {
  useVaultStore.getState().clear()
})

afterEach(() => {
  useVaultStore.getState().clear()
})

describe('TrashPage', () => {
  it('回收站为空时展示空状态', () => {
    useVaultStore.getState().setPayload(payload([]))
    renderPage()

    expect(screen.getByText('回收站为空')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /清空回收站/ })).not.toBeInTheDocument()
  })

  it('按删除时间倒序展示名称、时间与账号项数量', () => {
    useVaultStore.getState().setPayload(
      payload([
        { id: 't-old', credential: credential({ id: 'c-old', name: '旧凭据' }), deletedAt: OLDER },
        { id: 't-new', credential: credential({ id: 'c-new', name: '新凭据' }), deletedAt: NOW }
      ])
    )
    const { container } = renderPage()

    const names = Array.from(container.querySelectorAll('.trash-row-main strong')).map(
      (node) => node.textContent
    )
    expect(names).toEqual(['新凭据', '旧凭据'])
    expect(screen.getAllByText(/个账号项/)).toHaveLength(2)
  })

  it('列表不展示密码原文', () => {
    useVaultStore
      .getState()
      .setPayload(payload([{ id: 't1', credential: credential(), deletedAt: NOW }]))
    renderPage()

    expect(screen.queryByText('top-secret-value')).not.toBeInTheDocument()
  })

  it('恢复调用 store 并移出回收站', () => {
    useVaultStore
      .getState()
      .setPayload(
        payload([
          { id: 't1', credential: credential({ id: 'c9', name: '待恢复' }), deletedAt: NOW }
        ])
      )
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: '恢复 待恢复' }))

    expect(useVaultStore.getState().payload?.trash).toEqual([])
    expect(useVaultStore.getState().payload?.credentials[0]?.name).toBe('待恢复')
  })

  it('永久删除需确认，取消不改数据', async () => {
    useVaultStore
      .getState()
      .setPayload(
        payload([{ id: 't1', credential: credential({ name: '待删除' }), deletedAt: NOW }])
      )
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: '永久删除 待删除' }))
    const dialog = await confirmDialog()
    fireEvent.click(within(dialog).getByRole('button', { name: /取\s*消/ }))

    expect(useVaultStore.getState().payload?.trash).toHaveLength(1)
  })

  it('确认永久删除后移出回收站', async () => {
    useVaultStore
      .getState()
      .setPayload(
        payload([{ id: 't1', credential: credential({ name: '待删除' }), deletedAt: NOW }])
      )
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: '永久删除 待删除' }))
    const dialog = await confirmDialog()
    fireEvent.click(within(dialog).getByRole('button', { name: /永久删除/ }))

    await waitFor(() => expect(useVaultStore.getState().payload?.trash).toEqual([]))
  })

  it('清空回收站需确认', async () => {
    useVaultStore.getState().setPayload(
      payload([
        { id: 't1', credential: credential({ id: 'c1' }), deletedAt: NOW },
        { id: 't2', credential: credential({ id: 'c2' }), deletedAt: OLDER }
      ])
    )
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: /清空回收站/ }))
    const dialog = await confirmDialog()
    fireEvent.click(within(dialog).getByRole('button', { name: /清空回收站/ }))

    await waitFor(() => expect(useVaultStore.getState().payload?.trash).toEqual([]))
  })
})
