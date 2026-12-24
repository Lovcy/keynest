// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SEARCH_DEBOUNCE_MS } from '@shared/search'
import type { Credential, CredentialItem, VaultPayload } from '@shared/types/vault'
import { HomePage } from '../../../renderer/src/routes/HomePage'
import { VaultShell } from '../../../renderer/src/components/layout/VaultShell'
import { useSessionStore } from '../../../renderer/src/stores/session-store'
import { useUiStore } from '../../../renderer/src/stores/ui-store'
import { useVaultStore } from '../../../renderer/src/stores/vault-store'

const NOW = '2026-12-17T00:00:00.000Z'

function item(overrides: Partial<CredentialItem> = {}): CredentialItem {
  return {
    passwordHistory: [],
    id: 'i1',
    name: '主号',
    username: 'user@example.test',
    password: 'secret-123',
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
    url: '',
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
      { id: 'cat-2', name: '个人', builtin: true, order: 1 }
    ],
    tags: [
      { id: 'tag-1', name: '工作' },
      { id: 'tag-2', name: '重要' }
    ],
    images: {},
    credentials
  }
}

function renderHome(): void {
  render(
    <MemoryRouter initialEntries={['/vault']}>
      <Routes>
        <Route element={<VaultShell />}>
          <Route path="/vault" element={<HomePage />} />
        </Route>
        <Route path="/vault/credentials/:credentialId" element={<div>detail-page</div>} />
      </Routes>
    </MemoryRouter>
  )
}

function findFilterOption(label: string): Promise<HTMLElement> {
  return screen.findByText((content) => content.startsWith(`${label} (`), {
    selector: '.ant-select-item-option-content'
  })
}

async function chooseOption(label: string, option: string): Promise<void> {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: label }))
  const content = await findFilterOption(option)
  const optionElement = content.closest('.ant-select-item-option')
  if (!(optionElement instanceof HTMLElement)) throw new Error(`option not found: ${option}`)
  fireEvent.mouseDown(optionElement)
  fireEvent.click(optionElement)
}

function mainListCards(): HTMLElement[] {
  return within(screen.getByTestId('all-credentials')).queryAllByTestId('credential-card')
}

beforeEach(() => {
  useSessionStore.getState().applySnapshot({
    status: 'unlocked',
    filePath: 'C:/vaults/test.vault',
    vaultName: '测试密码库'
  })
  useSessionStore.getState().setBootstrapped(true)
  useVaultStore.getState().clear()
  useUiStore.getState().resetFilters()
})

afterEach(() => {
  useVaultStore.getState().clear()
  useUiStore.getState().resetFilters()
  vi.useRealTimers()
})

describe('HomePage 搜索', () => {
  it('输入停止 120ms 后才写入查询', async () => {
    useVaultStore.getState().setPayload(payload([credential()]))
    renderHome()
    vi.useFakeTimers()

    fireEvent.change(screen.getByLabelText('搜索凭据'), { target: { value: '办公' } })
    expect(useUiStore.getState().searchQuery).toBe('')

    await act(async () => {
      vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS)
    })
    expect(useUiStore.getState().searchQuery).toBe('办公')
  })

  it('按名称搜索并只展示命中凭据', async () => {
    useVaultStore
      .getState()
      .setPayload(
        payload([
          credential({ id: 'c1', name: '办公邮箱' }),
          credential({ id: 'c2', name: '私人账号' })
        ])
      )
    renderHome()

    fireEvent.change(screen.getByLabelText('搜索凭据'), { target: { value: '办公' } })

    await waitFor(() => expect(mainListCards()).toHaveLength(1))
    expect(within(mainListCards()[0]).getByText('办公邮箱')).toBeInTheDocument()
    expect(screen.getByText('搜索结果')).toBeInTheDocument()
  })

  it('密码、PIN 与卡号不参与搜索', async () => {
    useVaultStore.getState().setPayload(
      payload([
        credential({
          id: 'c1',
          name: '工资卡',
          type: 'bank-card',
          typeFields: { bankName: '示例银行', cardNumber: '6222000011112222' },
          items: [item({ password: '001234' })]
        })
      ])
    )
    renderHome()

    fireEvent.change(screen.getByLabelText('搜索凭据'), { target: { value: '001234' } })

    await waitFor(() => expect(screen.getByText('没有匹配的凭据')).toBeInTheDocument())
    expect(screen.getByText('没有匹配的凭据')).toBeInTheDocument()
    expect((screen.getByLabelText('搜索凭据') as HTMLInputElement).value).toBe('001234')

    fireEvent.change(screen.getByLabelText('搜索凭据'), { target: { value: '6222000011112222' } })
    await waitFor(() => expect(mainListCards()).toHaveLength(0))
    expect(screen.queryByText('工资卡')).not.toBeInTheDocument()
  })

  it('命中账号项时标注名称且不展示用户名', async () => {
    useVaultStore.getState().setPayload(
      payload([
        credential({
          id: 'c1',
          name: '示例站点',
          items: [
            item({ id: 'a', name: '主号', username: 'alpha@example.test', isDefault: true }),
            item({
              id: 'b',
              name: '',
              username: 'hidden-name@example.test',
              password: 'secret-456',
              isDefault: false
            })
          ]
        })
      ])
    )
    renderHome()

    fireEvent.change(screen.getByLabelText('搜索凭据'), {
      target: { value: 'alpha@example.test' }
    })

    await waitFor(() => expect(screen.getByText('命中账号项：主号')).toBeInTheDocument())
    expect(screen.queryByText(/alpha@example\.test/)).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('搜索凭据'), {
      target: { value: 'hidden-name@example.test' }
    })

    await waitFor(() => expect(screen.getByText('命中账号项')).toBeInTheDocument())
    expect(screen.queryByText(/hidden-name@example\.test/)).not.toBeInTheDocument()
  })
})

describe('HomePage 筛选', () => {
  it('类型与分类同时生效', async () => {
    useVaultStore
      .getState()
      .setPayload(
        payload([
          credential({ id: 'c1', name: '办公网站', type: 'website', categoryId: 'cat-1' }),
          credential({ id: 'c2', name: '办公银行卡', type: 'bank-card', categoryId: 'cat-1' }),
          credential({ id: 'c3', name: '个人银行卡', type: 'bank-card', categoryId: 'cat-2' })
        ])
      )
    renderHome()

    await chooseOption('筛选类型', '银行卡')
    await chooseOption('筛选分类', '办公')

    await waitFor(() => expect(mainListCards()).toHaveLength(1))
    expect(within(mainListCards()[0]).getByText('办公银行卡')).toBeInTheDocument()
  })

  it('多个标签必须全部命中', async () => {
    useVaultStore
      .getState()
      .setPayload(
        payload([
          credential({ id: 'c1', name: '两个标签', tagIds: ['tag-1', 'tag-2'] }),
          credential({ id: 'c2', name: '单个标签', tagIds: ['tag-1'] })
        ])
      )
    renderHome()

    const tagSelect = screen.getByRole('combobox', { name: '筛选标签' })
    fireEvent.mouseDown(tagSelect)
    fireEvent.click((await findFilterOption('工作')).closest('.ant-select-item-option')!)
    fireEvent.click((await findFilterOption('重要')).closest('.ant-select-item-option')!)

    await waitFor(() => expect(mainListCards()).toHaveLength(1))
    expect(within(mainListCards()[0]).getByText('两个标签')).toBeInTheDocument()
  })

  it('筛选下拉选项显示全库数量，零值显示 (0)', async () => {
    useVaultStore.getState().setPayload(
      payload([
        credential({
          id: 'c1',
          name: '办公网站',
          type: 'website',
          categoryId: 'cat-1',
          tagIds: ['tag-1']
        }),
        credential({ id: 'c2', name: '个人邮箱', type: 'email', categoryId: 'cat-2' })
      ])
    )
    renderHome()

    fireEvent.mouseDown(screen.getByRole('combobox', { name: '筛选类型' }))
    expect(
      await screen.findByText('网站 (1)', { selector: '.ant-select-item-option-content' })
    ).toBeInTheDocument()
    expect(
      screen.getByText('邮箱 (1)', { selector: '.ant-select-item-option-content' })
    ).toBeInTheDocument()
    expect(
      screen.getByText('游戏 (0)', { selector: '.ant-select-item-option-content' })
    ).toBeInTheDocument()

    fireEvent.mouseDown(screen.getByRole('combobox', { name: '筛选分类' }))
    expect(
      await screen.findByText('办公 (1)', { selector: '.ant-select-item-option-content' })
    ).toBeInTheDocument()
    expect(
      screen.getByText('个人 (1)', { selector: '.ant-select-item-option-content' })
    ).toBeInTheDocument()

    fireEvent.mouseDown(screen.getByRole('combobox', { name: '筛选标签' }))
    expect(
      await screen.findByText('工作 (1)', { selector: '.ant-select-item-option-content' })
    ).toBeInTheDocument()
    expect(
      screen.getByText('重要 (0)', { selector: '.ant-select-item-option-content' })
    ).toBeInTheDocument()
  })

  it('数量不随搜索与筛选变化，选中值只显示名称', async () => {
    useVaultStore.getState().setPayload(
      payload([
        credential({
          id: 'c1',
          name: '办公网站',
          type: 'website',
          categoryId: 'cat-1',
          tagIds: ['tag-1']
        }),
        credential({ id: 'c2', name: '个人邮箱', type: 'email', categoryId: 'cat-2' })
      ])
    )
    renderHome()

    fireEvent.change(screen.getByLabelText('搜索凭据'), { target: { value: '个人' } })
    await waitFor(() => expect(screen.getByText('搜索结果')).toBeInTheDocument())

    fireEvent.mouseDown(screen.getByRole('combobox', { name: '筛选分类' }))
    const officeOption = await screen.findByText('办公 (1)', {
      selector: '.ant-select-item-option-content'
    })
    const officeOptionElement = officeOption.closest('.ant-select-item-option')
    if (!(officeOptionElement instanceof HTMLElement)) throw new Error('option not found: 办公')
    fireEvent.mouseDown(officeOptionElement)
    fireEvent.click(officeOptionElement)

    await waitFor(() => expect(screen.getByText('没有匹配的凭据')).toBeInTheDocument())
    const selectedItem = document.querySelector('.ant-select-selection-item')
    expect(selectedItem).toHaveTextContent('办公')
    expect(selectedItem).not.toHaveTextContent('(1)')

    fireEvent.mouseDown(screen.getByRole('combobox', { name: '筛选类型' }))
    expect(
      await screen.findByText('邮箱 (1)', { selector: '.ant-select-item-option-content' })
    ).toBeInTheDocument()
    expect(
      screen.getByText('游戏 (0)', { selector: '.ant-select-item-option-content' })
    ).toBeInTheDocument()
  })

  it('分类或标签被删除后清除无效筛选', async () => {
    useVaultStore.getState().setPayload(payload([credential({ id: 'c1', name: '示例' })]))
    useUiStore.getState().setFilters({ categoryId: 'cat-missing', tagIds: ['tag-missing'] })
    renderHome()

    await waitFor(() => {
      const state = useUiStore.getState()
      expect(state.categoryId).toBeNull()
      expect(state.tagIds).toEqual([])
    })
    expect(screen.queryByText('搜索结果')).not.toBeInTheDocument()
  })

  it('清除全部条件后恢复全部凭据与预览', async () => {
    useVaultStore.getState().setPayload(
      payload([
        credential({
          id: 'c1',
          name: '收藏示例',
          favorite: true,
          lastUsedAt: '2026-12-17T03:00:00.000Z'
        }),
        credential({ id: 'c2', name: '普通示例' })
      ])
    )
    renderHome()

    expect(screen.getByTestId('favorite-preview')).toBeInTheDocument()
    expect(screen.getByTestId('recent-preview')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('搜索凭据'), { target: { value: '不存在' } })
    await waitFor(() => expect(screen.getByText('没有匹配的凭据')).toBeInTheDocument())
    expect(screen.queryByTestId('favorite-preview')).not.toBeInTheDocument()
    expect(screen.queryByTestId('recent-preview')).not.toBeInTheDocument()

    fireEvent.click(screen.getAllByRole('button', { name: '清除全部条件' })[0])

    await waitFor(() => expect(mainListCards()).toHaveLength(2))
    expect(screen.getByTestId('favorite-preview')).toBeInTheDocument()
    expect(screen.getByTestId('recent-preview')).toBeInTheDocument()
    expect(useUiStore.getState().searchQuery).toBe('')
  })
})

describe('HomePage 预览区块', () => {
  it('浏览首页与搜索不更新最近使用时间', async () => {
    useVaultStore
      .getState()
      .setPayload(
        payload([
          credential({ id: 'c1', name: '办公邮箱', favorite: true }),
          credential({ id: 'c2', name: '私人账号' })
        ])
      )
    renderHome()

    expect(screen.getByTestId('favorite-preview')).toBeInTheDocument()
    expect(screen.queryByTestId('recent-preview')).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('搜索凭据'), { target: { value: '办公' } })
    await waitFor(() => expect(mainListCards()).toHaveLength(1))

    expect(
      useVaultStore.getState().payload?.credentials.every((entry) => entry.lastUsedAt === null)
    ).toBe(true)
  })

  it('收藏展示全部，最近使用最多 6 条，主列表保留全部', () => {
    const credentials = Array.from({ length: 7 }, (_, index) =>
      credential({
        id: `c${index + 1}`,
        name: `凭据${index + 1}`,
        favorite: index === 0,
        lastUsedAt: `2026-12-17T0${index}:00:00.000Z`
      })
    )
    useVaultStore.getState().setPayload(payload(credentials))
    renderHome()

    const favoriteCards = within(screen.getByTestId('favorite-preview')).getAllByTestId(
      'credential-card'
    )
    expect(favoriteCards).toHaveLength(1)

    const recentCards = within(screen.getByTestId('recent-preview')).getAllByTestId(
      'credential-card'
    )
    expect(recentCards).toHaveLength(6)
    expect(within(recentCards[0]).getByText('凭据7')).toBeInTheDocument()

    expect(mainListCards()).toHaveLength(7)
  })
})
