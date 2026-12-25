// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { App as AntdApp } from 'antd'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Credential, VaultPayload } from '@shared/types/vault'
import { CategoryTagManagerModal } from '../../../renderer/src/components/credentials/CategoryTagManagerModal'
import { VaultShell } from '../../../renderer/src/components/layout/VaultShell'
import { HomePage } from '../../../renderer/src/routes/HomePage'
import { useSessionStore } from '../../../renderer/src/stores/session-store'
import { useVaultStore } from '../../../renderer/src/stores/vault-store'

const NOW = '2026-12-17T00:00:00.000Z'

function credential(overrides: Partial<Credential> = {}): Credential {
  return {
    id: 'c1',
    name: '示例凭据',
    type: 'website',
    url: '',
    typeFields: {},
    imageId: null,
    categoryId: null,
    tagIds: [],
    notes: '',
    favorite: false,
    pinned: false,
    items: [],
    createdAt: NOW,
    updatedAt: NOW,
    lastUsedAt: null,
    ...overrides
  }
}

function item(id: string, name: string, username: string, password: string, isDefault = false) {
  return {
    id,
    name,
    username,
    password,
    notes: '',
    isDefault,
    createdAt: NOW,
    updatedAt: NOW,
    passwordHistory: []
  }
}

function payload(credentials: Credential[]): VaultPayload {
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
    categories: [
      { id: 'cat-1', name: '办公', builtin: true, order: 0 },
      { id: 'cat-2', name: '自定义', builtin: false, order: 1 }
    ],
    tags: [{ id: 'tag-1', name: '内部' }],
    images: {},
    credentials
  }
}

function renderHome(): void {
  render(
    <AntdApp component={false}>
      <MemoryRouter initialEntries={['/vault']}>
        <Routes>
          <Route element={<VaultShell />}>
            <Route path="/vault" element={<HomePage />} />
          </Route>
          <Route path="/vault/credentials/:credentialId" element={<div>detail-page</div>} />
        </Routes>
      </MemoryRouter>
    </AntdApp>
  )
}

function currentModal(): ReturnType<typeof within> {
  const wraps = [...document.querySelectorAll<HTMLElement>('.ant-modal-wrap')]
  const visible = wraps.filter((element) => element.style.display !== 'none')
  const modal = visible.at(-1)?.querySelector('.ant-modal')
  if (!(modal instanceof HTMLElement)) throw new Error('modal not found')
  return within(modal)
}

beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto)
  useSessionStore.getState().applySnapshot({
    status: 'unlocked',
    filePath: 'C:/vaults/test.vault',
    vaultName: '测试密码库'
  })
  useSessionStore.getState().setBootstrapped(true)
  useVaultStore.getState().clear()
})

afterEach(() => {
  useVaultStore.getState().clear()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('HomePage 凭据卡片', () => {
  it('按置顶→收藏→更新时间排序并展示摘要', () => {
    useVaultStore.getState().setPayload(
      payload([
        credential({ id: 'normal', name: '普通凭据', updatedAt: '2026-12-17T01:00:00.000Z' }),
        credential({
          id: 'favorite',
          name: '收藏凭据',
          favorite: true,
          updatedAt: '2026-12-17T02:00:00.000Z'
        }),
        credential({
          id: 'pinned',
          name: '置顶凭据',
          pinned: true,
          updatedAt: '2026-12-17T03:00:00.000Z'
        })
      ])
    )
    renderHome()

    const mainList = within(screen.getByTestId('all-credentials'))
    const cards = mainList.getAllByTestId('credential-card')
    expect(within(cards[0]).getByText('置顶凭据')).toBeInTheDocument()
    expect(within(cards[1]).getByText('收藏凭据')).toBeInTheDocument()
    expect(within(cards[2]).getByText('普通凭据')).toBeInTheDocument()
  })

  it('卡片以头部、内容、底部分组展示账号数量、创建时间与最近使用时间', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-22T12:00:00.000Z'))
    useVaultStore.getState().setPayload(
      payload([
        credential({
          id: 'card-layout',
          name: '示例站点',
          categoryId: 'cat-1',
          tagIds: ['tag-1'],
          createdAt: '2026-06-18T12:00:00.000Z',
          lastUsedAt: '2026-06-22T10:00:00.000Z',
          items: [
            item('i1', '主号', 'user@example.test', 'secret-123', true),
            item('i2', '备用', '', '')
          ]
        })
      ])
    )
    renderHome()

    const card = within(screen.getByTestId('all-credentials')).getByTestId('credential-card')
    expect(card.querySelector('.credential-card-head')).not.toBeNull()
    expect(card.querySelector('.credential-card-content')).not.toBeNull()
    expect(card.querySelector('.credential-card-footer')).not.toBeNull()
    expect(within(card).getByText('2 个账号项')).toBeInTheDocument()
    expect(within(card).getByText('创建于 2026-06-18')).toBeInTheDocument()
    expect(within(card).getByText('最近使用 2小时前')).toBeInTheDocument()
  })

  it('没有最近使用记录时显示从未使用', () => {
    useVaultStore.getState().setPayload(payload([credential({ id: 'never-used' })]))
    renderHome()

    expect(screen.getByText('从未使用')).toBeInTheDocument()
  })

  it('长名称单行展示，悬停时用 Tooltip 展示完整名称', async () => {
    const longName = '非常长的凭据名称'.repeat(12)
    useVaultStore.getState().setPayload(payload([credential({ id: 'long-name', name: longName })]))
    renderHome()

    const title = screen.getByText(longName)
    expect(title).not.toHaveAttribute('title')

    fireEvent.mouseEnter(title)
    expect(await screen.findByRole('tooltip')).toHaveTextContent(longName)
  })

  it('卡片可聚焦并通过 Enter 进入详情', () => {
    useVaultStore
      .getState()
      .setPayload(payload([credential({ id: 'keyboard-enter', name: '键盘凭据' })]))
    renderHome()

    const card = within(screen.getByTestId('all-credentials')).getByTestId('credential-card')
    expect(card).toHaveAttribute('tabindex', '0')
    expect(card).toHaveAttribute('aria-label', '查看凭据 键盘凭据')

    fireEvent.keyDown(card, { key: 'Enter' })

    expect(screen.getByText('detail-page')).toBeInTheDocument()
  })

  it('卡片通过 Space 进入详情', () => {
    useVaultStore
      .getState()
      .setPayload(payload([credential({ id: 'keyboard-space', name: '空格凭据' })]))
    renderHome()

    const card = within(screen.getByTestId('all-credentials')).getByTestId('credential-card')
    fireEvent.keyDown(card, { key: ' ' })

    expect(screen.getByText('detail-page')).toBeInTheDocument()
  })

  it('操作按钮的键盘事件不触发卡片详情', () => {
    useVaultStore
      .getState()
      .setPayload(payload([credential({ id: 'keyboard-action', name: '操作凭据' })]))
    renderHome()

    fireEvent.keyDown(screen.getByRole('button', { name: '收藏 操作凭据' }), { key: 'Enter' })

    expect(screen.queryByText('detail-page')).not.toBeInTheDocument()
  })

  it('卡片不显示密码、备注、持卡人或完整卡号，银行卡只显示末四位', () => {
    useVaultStore.getState().setPayload(
      payload([
        credential({
          id: 'bank',
          name: '日常储蓄卡',
          type: 'bank-card',
          typeFields: { bankName: '示例银行', cardNumber: '00001234', holder: '张三' },
          notes: '这是备注全文',
          categoryId: 'cat-1',
          tagIds: ['tag-1'],
          items: [item('i1', '主卡', 'user@example.test', '001234', true)]
        })
      ])
    )
    renderHome()

    const card = within(screen.getByTestId('all-credentials')).getByTestId('credential-card')
    expect(within(card).getByText('日常储蓄卡')).toBeInTheDocument()
    expect(within(card).getByText('•••• 1234')).toBeInTheDocument()
    expect(within(card).getByText('1 个账号项')).toBeInTheDocument()

    for (const secret of ['user@example.test', '001234', '00001234', '张三', '这是备注全文']) {
      expect(card.textContent).not.toContain(secret)
    }
  })

  it('可切换收藏并保持卡片不跳转，显示收藏结果提示', async () => {
    useVaultStore.getState().setPayload(payload([credential({ id: 'c1', name: '示例' })]))
    renderHome()

    fireEvent.click(screen.getByRole('button', { name: '收藏 示例' }))
    expect(useVaultStore.getState().payload?.credentials[0].favorite).toBe(true)
    expect(await screen.findByText('已收藏「示例」')).toBeInTheDocument()
    expect(screen.queryByText('detail-page')).not.toBeInTheDocument()

    fireEvent.click(screen.getAllByRole('button', { name: '取消收藏 示例' })[0])
    expect(useVaultStore.getState().payload?.credentials[0].favorite).toBe(false)
    expect(await screen.findByText('已取消收藏「示例」')).toBeInTheDocument()
    expect(screen.queryByText('detail-page')).not.toBeInTheDocument()
  })

  it('默认列表视图，可切换网格且不改变凭据数据', () => {
    useVaultStore
      .getState()
      .setPayload(
        payload([
          credential({ id: 'view-a', name: '视图凭据 A' }),
          credential({ id: 'view-b', name: '视图凭据 B' })
        ])
      )
    renderHome()

    const all = screen.getByTestId('all-credentials')
    expect(all.querySelector('.credential-list')).not.toBeNull()
    expect(all.querySelector('.credential-grid')).toBeNull()
    const listCards = within(all).getAllByTestId('credential-card')
    expect(listCards).toHaveLength(2)
    expect(listCards[0]).toHaveClass('is-list')

    fireEvent.click(screen.getByRole('button', { name: '网格视图' }))

    expect(all.querySelector('.credential-grid')).not.toBeNull()
    expect(all.querySelector('.credential-list')).toBeNull()
    expect(within(all).getAllByTestId('credential-card')).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: '列表视图' }))

    expect(all.querySelector('.credential-list')).not.toBeNull()
    expect(within(all).getAllByTestId('credential-card')).toHaveLength(2)
    expect(useVaultStore.getState().payload?.credentials).toHaveLength(2)
  })

  it('空态与添加入口可用，保存错误显示固定文案', () => {
    useVaultStore.getState().setPayload(payload([]))
    useVaultStore.getState().setSaveError('E_SAVE_FAILED', '保存失败，请重试')
    renderHome()

    expect(screen.getByText('还没有凭据')).toBeInTheDocument()
    expect(screen.getByText('保存失败，请重试')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /添加第一条凭据/ }))
    expect(screen.getByText('名称')).toBeInTheDocument()
  })
})

describe('CategoryTagManagerModal', () => {
  function renderManager(): void {
    render(<CategoryTagManagerModal open onClose={vi.fn()} />)
  }

  it('拒绝重复分类并保护内置分类', () => {
    useVaultStore
      .getState()
      .setPayload(payload([credential({ id: 'c1', categoryId: 'cat-2', tagIds: ['tag-1'] })]))
    renderManager()

    expect(screen.getByRole('button', { name: '删除分类 办公' })).toBeDisabled()

    fireEvent.change(screen.getByLabelText('新分类名称'), { target: { value: ' 办公 ' } })
    fireEvent.click(screen.getByRole('button', { name: '添加分类' }))
    expect(screen.getByText('名称已存在')).toBeInTheDocument()
  })

  it('新增、重命名并删除自定义分类，凭据变为未分类', () => {
    useVaultStore
      .getState()
      .setPayload(payload([credential({ id: 'c1', categoryId: 'cat-2', tagIds: ['tag-1'] })]))
    renderManager()

    fireEvent.change(screen.getByLabelText('新分类名称'), { target: { value: '项目' } })
    fireEvent.click(screen.getByRole('button', { name: '添加分类' }))
    expect(screen.getByText('项目')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '重命名分类 自定义' }))
    fireEvent.change(screen.getByLabelText('分类名称'), { target: { value: '客户' } })
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))
    expect(
      useVaultStore.getState().payload?.categories.some((entry) => entry.name === '客户')
    ).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: '删除分类 客户' }))
    const dialog = currentModal()
    fireEvent.click(dialog.getByRole('button', { name: /删\s*除/ }))

    expect(useVaultStore.getState().payload?.credentials[0].categoryId).toBeNull()
  })

  it('删除标签只解除关联，不删除凭据', () => {
    useVaultStore
      .getState()
      .setPayload(payload([credential({ id: 'c1', categoryId: 'cat-2', tagIds: ['tag-1'] })]))
    renderManager()

    fireEvent.click(screen.getByRole('tab', { name: '标签' }))
    fireEvent.click(screen.getByRole('button', { name: '删除标签 内部' }))
    const dialog = currentModal()
    fireEvent.click(dialog.getByRole('button', { name: /删\s*除/ }))

    const state = useVaultStore.getState().payload
    expect(state?.tags).toEqual([])
    expect(state?.credentials).toHaveLength(1)
    expect(state?.credentials[0].tagIds).toEqual([])
  })

  it('可新增标签并拒绝重复名称', () => {
    useVaultStore.getState().setPayload(payload([]))
    renderManager()

    fireEvent.click(screen.getByRole('tab', { name: '标签' }))
    fireEvent.change(screen.getByLabelText('新标签名称'), { target: { value: '新标签' } })
    fireEvent.click(screen.getByRole('button', { name: '添加标签' }))
    expect(useVaultStore.getState().payload?.tags.some((tag) => tag.name === '新标签')).toBe(true)

    fireEvent.change(screen.getByLabelText('新标签名称'), { target: { value: '内部' } })
    fireEvent.click(screen.getByRole('button', { name: '添加标签' }))
    expect(screen.getByText('名称已存在')).toBeInTheDocument()
  })
})
