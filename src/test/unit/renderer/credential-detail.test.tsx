// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { StrictMode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Credential, CredentialItem, VaultPayload } from '@shared/types/vault'
import { CredentialDetailPage } from '../../../renderer/src/routes/CredentialDetailPage'
import { useSessionStore } from '../../../renderer/src/stores/session-store'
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
    categories: [{ id: 'cat-1', name: '办公', builtin: true, order: 0 }],
    tags: [{ id: 'tag-1', name: '内部' }],
    images: {},
    credentials
  }
}

function currentModal(): ReturnType<typeof within> {
  const wraps = [...document.querySelectorAll<HTMLElement>('.ant-modal-wrap')]
  const visible = wraps.filter((element) => element.style.display !== 'none')
  const modal = visible.at(-1)?.querySelector('.ant-modal')
  if (!(modal instanceof HTMLElement)) throw new Error('modal not found')
  return within(modal)
}

function renderDetail(credentialId: string) {
  return render(
    <MemoryRouter initialEntries={[`/vault/credentials/${credentialId}`]}>
      <Routes>
        <Route path="/vault" element={<div>home-page</div>} />
        <Route path="/vault/credentials/:credentialId" element={<CredentialDetailPage />} />
        <Route path="/locked" element={<div>locked-screen</div>} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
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
})

describe('CredentialDetailPage 头部', () => {
  it('标题与类型标签采用紧凑层级，且不再展示分类和自定义标签', () => {
    useVaultStore.getState().setPayload(
      payload([
        credential({
          categoryId: 'cat-1',
          tagIds: ['tag-1'],
          favorite: true,
          pinned: true
        })
      ])
    )
    renderDetail('c1')

    const header = document.querySelector<HTMLElement>('.credential-detail-header')
    expect(header).not.toBeNull()
    const headerQueries = within(header as HTMLElement)

    expect(headerQueries.getByRole('heading', { name: '示例凭据' })).toHaveClass(
      'credential-detail-title'
    )
    expect(headerQueries.getByText('网站')).toHaveClass('credential-detail-type')
    expect(headerQueries.getByText(/更新于/)).toHaveClass('credential-detail-updated')
    expect(header?.querySelector('.credential-avatar')).toBeNull()
    expect(headerQueries.queryByText('办公')).not.toBeInTheDocument()
    expect(headerQueries.queryByText('内部')).not.toBeInTheDocument()
    expect(headerQueries.queryByText('已收藏')).not.toBeInTheDocument()
    expect(headerQueries.queryByText('已置顶')).not.toBeInTheDocument()
    expect(headerQueries.queryByRole('button', { name: '取消收藏' })).not.toBeInTheDocument()
    expect(headerQueries.queryByRole('button', { name: '取消置顶' })).not.toBeInTheDocument()
  })
})

describe('CredentialDetailPage 基本信息', () => {
  it('只展示完整网址，不重复展示主机摘要', () => {
    useVaultStore
      .getState()
      .setPayload(payload([credential({ url: 'https://code.example.test/login' })]))
    renderDetail('c1')

    const infoSection = screen.getByRole('heading', { name: '基本信息' }).closest('.detail-section')
    expect(infoSection).not.toBeNull()
    const infoQueries = within(infoSection as HTMLElement)

    expect(infoQueries.getByText('网址')).toBeInTheDocument()
    expect(infoQueries.getByText('https://code.example.test/login')).toBeInTheDocument()
    expect(infoQueries.queryByText('code.example.test')).not.toBeInTheDocument()
  })
})

describe('CredentialDetailPage 明文显示', () => {
  it('进入详情默认明文，可隐藏、恢复，重新进入恢复明文', () => {
    useVaultStore.getState().setPayload(payload([credential()]))
    const first = renderDetail('c1')

    const secret = screen.getByText('secret-123')
    expect(secret.tagName).toBe('SPAN')
    expect(secret).toHaveClass('detail-secret')
    fireEvent.click(screen.getByRole('button', { name: '隐藏密码 主号' }))
    expect(screen.queryByText('secret-123')).not.toBeInTheDocument()
    expect(screen.getByText('••••••••')).toHaveClass('detail-secret')
    fireEvent.click(screen.getByRole('button', { name: '显示密码 主号' }))
    expect(screen.getByText('secret-123')).toHaveClass('detail-secret')

    first.unmount()
    renderDetail('c1')
    expect(screen.getByText('secret-123')).toBeInTheDocument()
  })

  it('多项账号默认全部展示，默认项仅标记不筛选，密码可独立隐藏', () => {
    useVaultStore.getState().setPayload(
      payload([
        credential({
          items: [
            item({ id: 'a', name: '主号', password: 'alpha', isDefault: true }),
            item({ id: 'b', name: '备用', password: 'beta', isDefault: false })
          ]
        })
      ])
    )
    renderDetail('c1')

    expect(screen.getByText('alpha')).toBeInTheDocument()
    expect(screen.getByText('beta')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: '选择账号项' })).not.toBeInTheDocument()
    expect(screen.queryByText('请选择账号项后查看密码或 PIN')).not.toBeInTheDocument()

    const primarySection = screen.getByRole('region', { name: '账号项 主号' })
    expect(within(primarySection).getByText('默认')).toBeInTheDocument()

    fireEvent.click(within(primarySection).getByRole('button', { name: '隐藏密码 主号' }))
    expect(screen.queryByText('alpha')).not.toBeInTheDocument()
    expect(screen.getByText('beta')).toBeInTheDocument()

    fireEvent.click(within(primarySection).getByRole('button', { name: '显示密码 主号' }))
    expect(screen.getByText('alpha')).toBeInTheDocument()
  })

  it('银行卡显示完整字段与 PIN，空用户名显示未设置', () => {
    useVaultStore.getState().setPayload(
      payload([
        credential({
          name: '工资卡',
          type: 'bank-card',
          typeFields: { bankName: '示例银行', cardNumber: '00001234', holder: '张三' },
          notes: '仅用于测试',
          items: [item({ username: '', password: '001234' })]
        })
      ])
    )
    renderDetail('c1')

    expect(screen.getByText('银行名称')).toBeInTheDocument()
    expect(screen.getByText('示例银行')).toBeInTheDocument()
    expect(screen.getByText('卡号')).toBeInTheDocument()
    expect(screen.getByText('00001234')).toBeInTheDocument()
    expect(screen.getByText('持卡人')).toBeInTheDocument()
    expect(screen.getByText('张三')).toBeInTheDocument()
    expect(screen.getByText('PIN')).toBeInTheDocument()
    expect(screen.getByText('001234')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '隐藏PIN 主号' })).toBeInTheDocument()
  })

  it('空用户名显示未设置', () => {
    useVaultStore
      .getState()
      .setPayload(
        payload([credential({ items: [item({ username: '', password: 'secret-123' })] })])
      )
    renderDetail('c1')

    expect(screen.getByText('用户名 / 账号')).toBeInTheDocument()
    expect(screen.getByText('未设置')).toBeInTheDocument()
  })

  it('锁定后离开详情且不保留明文', async () => {
    useVaultStore.getState().setPayload(payload([credential()]))
    useSessionStore.getState().markLocked('manual')
    renderDetail('c1')

    await screen.findByText('locked-screen')
    expect(screen.queryByText('secret-123')).not.toBeInTheDocument()
  })
})

describe('CredentialDetailPage 最近使用', () => {
  it('进入详情后记录最近使用时间且不改动编辑时间', () => {
    useVaultStore.getState().setPayload(payload([credential()]))
    renderDetail('c1')

    const entry = useVaultStore.getState().payload?.credentials[0]
    expect(entry?.lastUsedAt).not.toBeNull()
    expect(entry?.updatedAt).toBe(NOW)
  })

  it('一次进入只写入一版最近使用记录', () => {
    useVaultStore.getState().setPayload(payload([credential()]))
    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/vault/credentials/c1']}>
          <Routes>
            <Route path="/vault/credentials/:credentialId" element={<CredentialDetailPage />} />
          </Routes>
        </MemoryRouter>
      </StrictMode>
    )

    expect(useVaultStore.getState().payload?.vault.revision).toBe(2)
  })

  it('锁定态不记录最近使用时间', async () => {
    useVaultStore.getState().setPayload(payload([credential()]))
    useSessionStore.getState().markLocked('manual')
    renderDetail('c1')

    await screen.findByText('locked-screen')
    expect(useVaultStore.getState().payload?.credentials[0].lastUsedAt).toBeNull()
  })
})

describe('CredentialDetailPage 编辑与删除', () => {
  it('编辑保存后详情更新', async () => {
    useVaultStore.getState().setPayload(payload([credential()]))
    renderDetail('c1')

    fireEvent.click(screen.getByRole('button', { name: /编辑凭据/ }))
    fireEvent.change(screen.getByLabelText('凭据名称'), { target: { value: '改名后的凭据' } })
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: '改名后的凭据' })).toBeInTheDocument()
    )
    expect(useVaultStore.getState().payload?.credentials[0].name).toBe('改名后的凭据')
  })

  it('确认删除后返回工作台', async () => {
    useVaultStore.getState().setPayload(payload([credential()]))
    renderDetail('c1')

    fireEvent.click(screen.getByRole('button', { name: /删除凭据/ }))
    const dialog = currentModal()
    expect(dialog.getByText(/1 个账号项/)).toBeInTheDocument()
    expect(dialog.queryByText('secret-123')).not.toBeInTheDocument()
    fireEvent.click(dialog.getByRole('button', { name: /删\s*除/ }))

    await screen.findByText('home-page')
    expect(useVaultStore.getState().payload?.credentials).toEqual([])
  })
})
