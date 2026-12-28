// @vitest-environment jsdom
import { App as AntdApp } from 'antd'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Credential, CredentialItem, VaultPayload } from '@shared/types/vault'
import type { WorkbenchApi } from '@shared/types/ipc'
import { CredentialCard } from '../../../renderer/src/components/credentials/CredentialCard'
import { CredentialDetailPage } from '../../../renderer/src/routes/CredentialDetailPage'
import { useSessionStore } from '../../../renderer/src/stores/session-store'
import { useVaultStore } from '../../../renderer/src/stores/vault-store'

const NOW = '2026-12-18T00:00:00.000Z'

type WorkbenchWindow = { workbench?: WorkbenchApi }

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
    schemaVersion: 5,
    vault: {
      id: 'vault-1',
      name: '测试密码库',
      createdAt: NOW,
      updatedAt: NOW,
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    tags: [],
    images: {},
    credentials
  }
}

function installWorkbench(options: { copyOk?: boolean; openOk?: boolean } = {}) {
  const copy = vi.fn(async () =>
    options.copyOk === false
      ? {
          ok: false as const,
          error: { code: 'E_CLIPBOARD_FAILED' as const, message: '无法访问系统剪贴板' }
        }
      : { ok: true as const, data: { clearAt: 31_000 } }
  )
  const openUrl = vi.fn(async () =>
    options.openOk === false
      ? {
          ok: false as const,
          error: {
            code: 'E_OPEN_URL_FAILED' as const,
            message: '无法打开网站，请检查系统默认浏览器'
          }
        }
      : { ok: true as const, data: undefined }
  )
  const save = vi.fn(async () => ({ ok: true as const, data: { savedAt: NOW, revision: 2 } }))

  ;(window as unknown as WorkbenchWindow).workbench = {
    clipboard: { copy, clear: vi.fn(async () => ({ ok: true, data: undefined })) },
    shell: { openUrl },
    vault: { save },
    events: { onClipboardCleared: vi.fn(() => () => undefined) }
  } as unknown as WorkbenchApi

  return { copy, openUrl, save }
}

function renderDetail(credentialId: string) {
  return render(
    <AntdApp>
      <MemoryRouter initialEntries={[`/vault/credentials/${credentialId}`]}>
        <Routes>
          <Route path="/vault" element={<div>home-page</div>} />
          <Route path="/vault/credentials/:credentialId" element={<CredentialDetailPage />} />
          <Route path="/locked" element={<div>locked-screen</div>} />
        </Routes>
      </MemoryRouter>
    </AntdApp>
  )
}

function renderCard(entry: Credential) {
  return render(
    <AntdApp>
      <MemoryRouter initialEntries={['/vault']}>
        <Routes>
          <Route
            path="/vault"
            element={<CredentialCard credential={entry} tagNames={[]} image={null} />}
          />
          <Route path="/vault/credentials/:credentialId" element={<div>detail-page</div>} />
        </Routes>
      </MemoryRouter>
    </AntdApp>
  )
}

async function clickMenuItem(label: string): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: /更多操作/ }))
  const text = await screen.findByText(label)
  const menuItem = text.closest('li')
  if (!menuItem) throw new Error(`menu item not found: ${label}`)
  fireEvent.click(menuItem)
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
  delete (window as unknown as WorkbenchWindow).workbench
})

describe('详情页快捷操作', () => {
  it('空字段不显示复制与打开网站入口', () => {
    installWorkbench()
    useVaultStore
      .getState()
      .setPayload(payload([credential({ items: [item({ username: '', password: '' })] })]))
    renderDetail('c1')

    expect(screen.queryByRole('button', { name: /复制账号/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /复制密码/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /打开网站/ })).not.toBeInTheDocument()
  })

  it('复制账号写入原值并显示自动清除时间', async () => {
    const { copy } = installWorkbench()
    useVaultStore.getState().setPayload(payload([credential()]))
    renderDetail('c1')

    fireEvent.click(screen.getByRole('button', { name: '复制账号 主号' }))

    await waitFor(() =>
      expect(copy).toHaveBeenCalledWith({ value: 'user@example.test', kind: 'username' })
    )
    expect(await screen.findByText('账号已复制，30 秒后自动清除')).toBeInTheDocument()
    expect(useVaultStore.getState().payload?.credentials[0].lastUsedAt).not.toBeNull()
  })

  it('邮箱凭据使用邮箱地址文案', async () => {
    const { copy } = installWorkbench()
    useVaultStore.getState().setPayload(payload([credential({ type: 'email' })]))
    renderDetail('c1')

    fireEvent.click(screen.getByRole('button', { name: '复制邮箱地址 主号' }))
    await waitFor(() =>
      expect(copy).toHaveBeenCalledWith({ value: 'user@example.test', kind: 'username' })
    )
    expect(await screen.findByText('邮箱地址已复制，30 秒后自动清除')).toBeInTheDocument()
  })

  it('银行卡可复制卡号与 PIN，PIN 保留前导零', async () => {
    const { copy } = installWorkbench()
    useVaultStore.getState().setPayload(
      payload([
        credential({
          type: 'bank-card',
          typeFields: { bankName: '示例银行', cardNumber: '00001234' },
          items: [item({ username: '', password: '001234' })]
        })
      ])
    )
    renderDetail('c1')

    fireEvent.click(screen.getByRole('button', { name: '复制卡号' }))
    await waitFor(() =>
      expect(copy).toHaveBeenCalledWith({ value: '00001234', kind: 'card-number' })
    )

    fireEvent.click(screen.getByRole('button', { name: '复制PIN 主号' }))
    await waitFor(() => expect(copy).toHaveBeenCalledWith({ value: '001234', kind: 'pin' }))
  })

  it('多项无默认项时仍全部展示，并保留各账号项复制入口', () => {
    installWorkbench()
    useVaultStore.getState().setPayload(
      payload([
        credential({
          items: [
            item({ id: 'a', name: '主号', isDefault: false }),
            item({ id: 'b', name: '备用', isDefault: false })
          ]
        })
      ])
    )
    renderDetail('c1')

    expect(screen.getAllByText(/user@example\.test/)).toHaveLength(2)
    expect(screen.queryByText('请选择账号项后查看密码或 PIN')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '复制账号 主号' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '复制账号 备用' })).toBeInTheDocument()
  })

  it('暂不提供快捷登录入口，打开网站仍可用', () => {
    const { openUrl } = installWorkbench()
    useVaultStore.getState().setPayload(payload([credential({ url: 'example.test/login' })]))
    renderDetail('c1')

    expect(screen.queryByRole('button', { name: /快捷登录/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /打开网站/ }))
    return waitFor(() => expect(openUrl).toHaveBeenCalledWith('https://example.test/login'))
  })

  it('复制失败显示固定提示且不声称成功', async () => {
    installWorkbench({ copyOk: false })
    useVaultStore.getState().setPayload(payload([credential()]))
    renderDetail('c1')

    fireEvent.click(screen.getByRole('button', { name: '复制账号 主号' }))
    expect(await screen.findByText('无法访问系统剪贴板')).toBeInTheDocument()
    expect(screen.queryByText(/已复制/)).not.toBeInTheDocument()
  })
})

describe('首页卡片快捷操作', () => {
  it('无有效网址时保留收藏与更多操作，不显示打开网站', () => {
    installWorkbench()
    const entry = credential({ url: '' })
    useVaultStore.getState().setPayload(payload([entry]))
    renderCard(entry)

    expect(screen.queryByRole('button', { name: /打开网站/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '收藏 示例凭据' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /更多操作/ })).toBeInTheDocument()
    // 没有网址时用占位元素顶住打开网站按钮的位置，保证各行图标对齐。
    expect(document.querySelector('.credential-card-action-slot')).not.toBeNull()
  })

  it('有网址时不渲染占位元素', () => {
    installWorkbench()
    const entry = credential({ url: 'https://example.test/login' })
    useVaultStore.getState().setPayload(payload([entry]))
    renderCard(entry)

    expect(screen.getByRole('button', { name: /打开网站/ })).toBeInTheDocument()
    expect(document.querySelector('.credential-card-action-slot')).toBeNull()
  })

  it('置顶从更多菜单切换且不进入详情', async () => {
    installWorkbench()
    const entry = credential({ url: '' })
    useVaultStore.getState().setPayload(payload([entry]))
    renderCard(entry)

    expect(screen.queryByRole('button', { name: /置顶/ })).not.toBeInTheDocument()
    await clickMenuItem('置顶')

    expect(useVaultStore.getState().payload?.credentials[0].pinned).toBe(true)
    expect(screen.queryByText('detail-page')).not.toBeInTheDocument()
  })

  it('更多菜单保留复制入口且不显示快捷登录', async () => {
    installWorkbench()
    const entry = credential({ url: 'example.test' })
    useVaultStore.getState().setPayload(payload([entry]))
    renderCard(entry)

    fireEvent.click(screen.getByRole('button', { name: /更多操作/ }))

    expect(await screen.findByText('复制账号')).toBeInTheDocument()
    expect(screen.getByText('复制密码')).toBeInTheDocument()
    expect(screen.queryByText('快捷登录')).not.toBeInTheDocument()
  })

  it('卡片菜单不提供卡号复制', async () => {
    installWorkbench()
    const entry = credential({
      type: 'bank-card',
      typeFields: { cardNumber: '00001234' },
      items: [item({ username: '', password: '001234' })]
    })
    useVaultStore.getState().setPayload(payload([entry]))
    renderCard(entry)

    fireEvent.click(screen.getByRole('button', { name: /更多操作/ }))
    expect(await screen.findByText('复制PIN')).toBeInTheDocument()
    expect(screen.queryByText('复制卡号')).not.toBeInTheDocument()
    expect(screen.queryByText('00001234')).not.toBeInTheDocument()
  })

  it('打开网站不触发进入详情', async () => {
    const { openUrl } = installWorkbench()
    const entry = credential({ url: 'example.test' })
    useVaultStore.getState().setPayload(payload([entry]))
    renderCard(entry)

    fireEvent.click(screen.getByRole('button', { name: /打开网站/ }))
    await waitFor(() => expect(openUrl).toHaveBeenCalledWith('https://example.test/'))
    expect(screen.queryByText('detail-page')).not.toBeInTheDocument()
  })

  it('多项无默认项时先选择账号项再执行复制', async () => {
    const { copy } = installWorkbench()
    const entry = credential({
      items: [
        item({ id: 'a', name: '主号', username: 'alpha@example.test', isDefault: false }),
        item({ id: 'b', name: '备用', username: 'beta@example.test', isDefault: false })
      ]
    })
    useVaultStore.getState().setPayload(payload([entry]))
    renderCard(entry)

    await clickMenuItem('复制账号')
    expect(await screen.findByText('选择账号项')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /备\s*用/ }))

    await waitFor(() =>
      expect(copy).toHaveBeenCalledWith({ value: 'beta@example.test', kind: 'username' })
    )
    expect(screen.queryByText('detail-page')).not.toBeInTheDocument()
  })

  it('复制失败不更新最近使用时间', async () => {
    installWorkbench({ copyOk: false })
    const entry = credential()
    useVaultStore.getState().setPayload(payload([entry]))
    renderCard(entry)

    await clickMenuItem('复制账号')
    expect(await screen.findByText('无法访问系统剪贴板')).toBeInTheDocument()
    expect(useVaultStore.getState().payload?.credentials[0].lastUsedAt).toBeNull()
  })
})
