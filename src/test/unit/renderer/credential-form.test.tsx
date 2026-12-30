// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Credential, CredentialItem, VaultPayload } from '@shared/types/vault'
import { CredentialFormDrawer } from '../../../renderer/src/components/credentials/CredentialFormDrawer'
import { DeleteCredentialModal } from '../../../renderer/src/components/credentials/DeleteCredentialModal'
import { useVaultStore } from '../../../renderer/src/stores/vault-store'

const NOW = '2026-12-17T00:00:00.000Z'
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])

function makeCredential(overrides: Partial<Credential> = {}): Credential {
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
    items: [],
    createdAt: NOW,
    updatedAt: NOW,
    lastUsedAt: null,
    ...overrides
  }
}

function makeItem(overrides: Partial<CredentialItem> = {}): CredentialItem {
  return {
    id: 'item-1',
    name: '主号',
    username: 'demo@example.test',
    password: 'demo-password-123',
    notes: '',
    isDefault: false,
    createdAt: NOW,
    updatedAt: NOW,
    passwordHistory: [],
    ...overrides
  }
}

function makePayload(credentials: Credential[] = []): VaultPayload {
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
    tags: [{ id: 'tag-1', name: '内部' }],
    images: {},
    credentials
  }
}

async function chooseOption(label: string, option: string): Promise<void> {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: label }))
  const content = await screen.findByText(option, {
    selector: '.ant-select-item-option-content'
  })
  const item = content.closest('.ant-select-item-option')
  if (!(item instanceof HTMLElement)) throw new Error(`option not found: ${option}`)
  fireEvent.mouseDown(item)
  fireEvent.click(item)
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
  ;(window as unknown as { workbench: unknown }).workbench = {
    password: {
      generate: vi.fn(async () => ({ ok: true as const, data: { value: 'Generated-123!' } }))
    },
    events: { onLocked: vi.fn(() => () => undefined) }
  }
})

afterEach(() => {
  useVaultStore.getState().clear()
  vi.unstubAllGlobals()
  delete (window as unknown as { workbench?: unknown }).workbench
})

describe('CredentialFormDrawer', () => {
  it('创建无网址凭据并支持标签', async () => {
    useVaultStore.getState().setPayload(makePayload())
    const onClose = vi.fn()
    render(<CredentialFormDrawer open initial={null} onClose={onClose} />)

    fireEvent.change(screen.getByLabelText('凭据名称'), { target: { value: '公司后台' } })
    await chooseOption('标签', '内部')
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const saved = useVaultStore.getState().payload?.credentials[0]
    expect(saved).toMatchObject({
      name: '公司后台',
      url: '',
      type: 'website',
      tagIds: ['tag-1']
    })
  })

  it('银行卡可只填写名称与 PIN', async () => {
    useVaultStore.getState().setPayload(makePayload())
    const onClose = vi.fn()
    render(<CredentialFormDrawer open initial={null} onClose={onClose} />)

    fireEvent.change(screen.getByLabelText('凭据名称'), { target: { value: '日常储蓄卡' } })
    await chooseOption('凭据类型', '银行卡')
    fireEvent.click(screen.getByRole('button', { name: '添加账号项' }))
    fireEvent.change(screen.getByLabelText('账号项 1 PIN'), { target: { value: '001234' } })
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const saved = useVaultStore.getState().payload?.credentials[0]
    expect(saved).toMatchObject({ name: '日常储蓄卡', type: 'bank-card', url: '' })
    expect(saved?.items[0]).toMatchObject({ username: '', password: '001234' })
  })

  it('名称必填且网址只接受 HTTP/HTTPS', () => {
    useVaultStore.getState().setPayload(makePayload())
    render(<CredentialFormDrawer open initial={null} onClose={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))
    expect(screen.getByText('请输入凭据名称')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('凭据名称'), { target: { value: '示例' } })
    fireEvent.change(screen.getByLabelText('网址'), { target: { value: 'javascript:alert(1)' } })
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    expect(screen.getByText('网址格式不正确，仅支持 HTTP/HTTPS')).toBeInTheDocument()
    expect(useVaultStore.getState().payload?.credentials).toEqual([])
  })

  it('校验错误显示在对应字段附近', () => {
    useVaultStore.getState().setPayload(makePayload())
    render(<CredentialFormDrawer open initial={null} onClose={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    const nameItem = screen.getByLabelText('凭据名称').closest('.ant-form-item')
    expect(nameItem).not.toBeNull()
    expect(within(nameItem as HTMLElement).getByText('请输入凭据名称')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('凭据名称'), { target: { value: '示例' } })
    fireEvent.change(screen.getByLabelText('网址'), { target: { value: 'javascript:alert(1)' } })
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    const urlItem = screen.getByLabelText('网址').closest('.ant-form-item')
    expect(urlItem).not.toBeNull()
    expect(
      within(urlItem as HTMLElement).getByText('网址格式不正确，仅支持 HTTP/HTTPS')
    ).toBeInTheDocument()
  })

  it('有未保存修改时关闭抽屉会提示，可继续编辑或放弃', () => {
    useVaultStore.getState().setPayload(makePayload())
    const onClose = vi.fn()
    render(<CredentialFormDrawer open initial={null} onClose={onClose} />)

    fireEvent.change(screen.getByLabelText('凭据名称'), { target: { value: '未保存草稿' } })
    fireEvent.click(screen.getByRole('button', { name: /取\s*消/ }))

    let dialog = currentModal()
    expect(dialog.getByText('放弃未保存的修改？')).toBeInTheDocument()
    fireEvent.click(dialog.getByRole('button', { name: '继续编辑' }))

    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByLabelText('凭据名称')).toHaveValue('未保存草稿')

    fireEvent.click(screen.getByRole('button', { name: /取\s*消/ }))
    dialog = currentModal()
    fireEvent.click(dialog.getByRole('button', { name: '放弃修改' }))

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('没有修改时关闭抽屉直接关闭', () => {
    useVaultStore.getState().setPayload(makePayload())
    const onClose = vi.fn()
    render(<CredentialFormDrawer open initial={null} onClose={onClose} />)

    fireEvent.click(screen.getByRole('button', { name: /取\s*消/ }))

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('设置第二个账号项为默认项并归一化', async () => {
    useVaultStore.getState().setPayload(makePayload())
    const onClose = vi.fn()
    render(<CredentialFormDrawer open initial={null} onClose={onClose} />)

    fireEvent.change(screen.getByLabelText('凭据名称'), { target: { value: '多账号' } })
    fireEvent.click(screen.getByRole('button', { name: '添加账号项' }))
    fireEvent.click(screen.getByRole('button', { name: '添加账号项' }))
    fireEvent.change(screen.getByLabelText('账号项 1 名称'), { target: { value: '主号' } })
    fireEvent.change(screen.getByLabelText('账号项 2 名称'), { target: { value: '备用' } })

    await chooseOption('默认账号项', '备用')
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const items = useVaultStore.getState().payload?.credentials[0].items ?? []
    expect(items.map((item) => item.isDefault)).toEqual([false, true])
  })

  it('账号项卡片显示序号与默认项标记', async () => {
    useVaultStore.getState().setPayload(makePayload())
    render(<CredentialFormDrawer open initial={null} onClose={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: '添加账号项' }))
    fireEvent.click(screen.getByRole('button', { name: '添加账号项' }))

    const cards = [...document.querySelectorAll<HTMLElement>('.account-item-card')]
    expect(cards).toHaveLength(2)
    expect(within(cards[0] as HTMLElement).getByText('账号项 1')).toBeTruthy()
    expect(within(cards[1] as HTMLElement).getByText('账号项 2')).toBeTruthy()

    await chooseOption('默认账号项', '账号 2')

    expect(within(cards[1] as HTMLElement).getByText('默认')).toBeTruthy()
    expect(within(cards[0] as HTMLElement).queryByText('默认')).toBeNull()
  })

  it('「添加账号项」入口打开时追加一个空白账号项并滚动定位到它', async () => {
    const scrollSpy = vi.spyOn(Element.prototype, 'scrollTop', 'set')
    const credential = makeCredential({ items: [makeItem()] })
    useVaultStore.getState().setPayload(makePayload([credential]))
    render(
      <CredentialFormDrawer open initial={credential} addItemToken="request-1" onClose={vi.fn()} />
    )

    const cards = [...document.querySelectorAll<HTMLElement>('.account-item-card')]
    expect(cards).toHaveLength(2)
    expect(within(cards[0] as HTMLElement).getByText('账号项 1')).toBeTruthy()
    expect(within(cards[1] as HTMLElement).getByText('账号项 2')).toBeTruthy()
    expect(within(cards[1] as HTMLElement).getByLabelText('账号项 2 名称')).toHaveValue('')

    await waitFor(() => expect(scrollSpy).toHaveBeenCalled())
    scrollSpy.mockRestore()
  })

  it('未带添加标记打开抽屉时保持原有账号项', () => {
    const credential = makeCredential({ items: [makeItem()] })
    useVaultStore.getState().setPayload(makePayload([credential]))
    render(<CredentialFormDrawer open initial={credential} onClose={vi.fn()} />)

    expect(document.querySelectorAll('.account-item-card')).toHaveLength(1)
  })

  it('追加的账号项放弃修改后不落盘', async () => {
    const credential = makeCredential({ items: [makeItem()] })
    useVaultStore.getState().setPayload(makePayload([credential]))
    render(
      <CredentialFormDrawer open initial={credential} addItemToken="request-2" onClose={vi.fn()} />
    )

    fireEvent.change(screen.getByLabelText('账号项 2 名称'), { target: { value: '备用号' } })
    fireEvent.click(screen.getByRole('button', { name: /取\s*消/ }))

    currentModal().getByRole('button', { name: '放弃修改' }).click()

    expect(useVaultStore.getState().payload?.credentials[0]?.items).toHaveLength(1)
  })

  it('删除最后一个账号项后凭据仍然保留', async () => {
    useVaultStore.getState().setPayload(makePayload())
    const onClose = vi.fn()
    render(<CredentialFormDrawer open initial={null} onClose={onClose} />)

    fireEvent.change(screen.getByLabelText('凭据名称'), { target: { value: '无账号凭据' } })
    fireEvent.click(screen.getByRole('button', { name: '添加账号项' }))
    fireEvent.click(screen.getByRole('button', { name: '删除账号项' }))

    const dialog = currentModal()
    fireEvent.click(dialog.getByRole('button', { name: /删\s*除/ }))
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const saved = useVaultStore.getState().payload?.credentials[0]
    expect(saved).toMatchObject({ name: '无账号凭据' })
    expect(saved?.items).toEqual([])
  })

  it('类型切换取消保持原值，确认后丢弃不适用字段', async () => {
    const bank = makeCredential({
      id: 'bank',
      name: '工资卡',
      type: 'bank-card',
      typeFields: { bankName: '示例银行', cardNumber: '00001234', holder: '张三' }
    })
    useVaultStore.getState().setPayload(makePayload([bank]))
    const onClose = vi.fn()
    const firstRender = render(<CredentialFormDrawer open initial={bank} onClose={onClose} />)

    await chooseOption('凭据类型', '网站')
    await screen.findByText('切换凭据类型')
    let dialog = currentModal()
    expect(dialog.getByText('银行名称')).toBeInTheDocument()
    expect(dialog.getByText('卡号')).toBeInTheDocument()
    expect(dialog.getByText('持卡人')).toBeInTheDocument()
    fireEvent.click(dialog.getByRole('button', { name: /取\s*消/ }))
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(useVaultStore.getState().payload?.credentials[0]).toMatchObject({
      type: 'bank-card',
      typeFields: { bankName: '示例银行', cardNumber: '00001234', holder: '张三' }
    })

    firstRender.unmount()
    onClose.mockClear()
    render(<CredentialFormDrawer open initial={bank} onClose={onClose} />)
    await chooseOption('凭据类型', '网站')
    await screen.findByText('切换凭据类型')
    dialog = currentModal()
    fireEvent.click(dialog.getByRole('button', { name: '确认切换' }))
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(useVaultStore.getState().payload?.credentials[0]).toMatchObject({
      type: 'website',
      typeFields: {}
    })
  })

  it('图片可进入草稿、非法图片被拒绝、删除后回退占位', async () => {
    useVaultStore.getState().setPayload(makePayload())
    const onClose = vi.fn()
    render(<CredentialFormDrawer open initial={null} onClose={onClose} />)

    fireEvent.change(screen.getByLabelText('凭据名称'), { target: { value: '带图片凭据' } })
    const input = screen.getByTestId('credential-image-input')
    fireEvent.change(input, {
      target: { files: [new File([PNG_BYTES], 'logo.png', { type: 'image/png' })] }
    })
    await screen.findByRole('button', { name: '删除图片' })

    fireEvent.change(input, {
      target: { files: [new File(['not-an-image'], 'fake.png', { type: 'image/png' })] }
    })
    await screen.findByText('不支持的图片格式')

    fireEvent.click(screen.getByRole('button', { name: '删除图片' }))
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const state = useVaultStore.getState()
    expect(state.payload?.credentials[0].imageId).toBeNull()
    expect(state.payload?.images).toEqual({})
  })
  it('生成器可把结果填入空密码框且不触发保存', async () => {
    useVaultStore.getState().setPayload(makePayload())
    render(<CredentialFormDrawer open initial={null} onClose={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: /添加账号项/ }))
    fireEvent.click(screen.getByRole('button', { name: /生\s*成/ }))

    const generated = await screen.findByLabelText('生成的密码')
    await waitFor(() => expect(generated).toHaveValue('Generated-123!'))

    fireEvent.click(screen.getByRole('button', { name: /填\s*入/ }))

    await waitFor(() =>
      expect(screen.getByLabelText('账号项 1 密码')).toHaveValue('Generated-123!')
    )
    expect(useVaultStore.getState().payload?.credentials).toEqual([])
  })

  it('覆盖非空密码前需确认，取消则不改数据', async () => {
    const credential = makeCredential({
      items: [
        {
          passwordHistory: [],
          id: 'item-1',
          name: '',
          username: 'user@example.test',
          password: 'old-password',
          notes: '',
          isDefault: true,
          createdAt: NOW,
          updatedAt: NOW
        }
      ]
    })
    useVaultStore.getState().setPayload(makePayload([credential]))
    render(<CredentialFormDrawer open initial={credential} onClose={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: /生\s*成/ }))
    const generated = await screen.findByLabelText('生成的密码')
    await waitFor(() => expect(generated).toHaveValue('Generated-123!'))
    fireEvent.click(screen.getByRole('button', { name: /填\s*入/ }))

    await waitFor(() => {
      const dialog = document.querySelector<HTMLElement>('.ant-modal-confirm')
      if (!(dialog instanceof HTMLElement)) throw new Error('confirm dialog not found')
      expect(within(dialog).getAllByText('覆盖已填写的密码？').length).toBeGreaterThan(0)
    })

    const dialog = document.querySelector<HTMLElement>('.ant-modal-confirm')
    if (!(dialog instanceof HTMLElement)) throw new Error('confirm dialog not found')
    fireEvent.click(within(dialog).getByRole('button', { name: /取\s*消/ }))

    expect(screen.getByLabelText('账号项 1 密码')).toHaveValue('old-password')
  })
})

describe('DeleteCredentialModal', () => {
  it('只显示名称与账号项数量，不泄露秘密', () => {
    const credential = makeCredential({
      name: '示例凭据',
      notes: '这是备注全文',
      items: [
        {
          passwordHistory: [],
          id: 'i1',
          name: '主号',
          username: 'user@example.test',
          password: '001234',
          notes: '',
          isDefault: true,
          createdAt: NOW,
          updatedAt: NOW
        },
        {
          passwordHistory: [],
          id: 'i2',
          name: '备用',
          username: 'other@example.test',
          password: 'abcdef',
          notes: '',
          isDefault: false,
          createdAt: NOW,
          updatedAt: NOW
        }
      ]
    })
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(
      <DeleteCredentialModal
        credential={credential}
        open
        onCancel={onCancel}
        onConfirm={onConfirm}
      />
    )

    expect(screen.getByText(/示例凭据/)).toBeInTheDocument()
    expect(screen.getByText(/2 个账号项/)).toBeInTheDocument()
    for (const secret of [
      'user@example.test',
      '001234',
      'other@example.test',
      'abcdef',
      '这是备注全文'
    ]) {
      expect(document.body.textContent).not.toContain(secret)
    }

    fireEvent.click(screen.getByRole('button', { name: /取\s*消/ }))
    expect(onCancel).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /删\s*除/ }))
    expect(onConfirm).toHaveBeenCalled()
  })
})
