// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import type { Credential, CredentialItem, VaultPayload } from '@shared/types/vault'
import { SecurityAuditPage } from '../../../renderer/src/routes/SecurityAuditPage'
import { useVaultStore } from '../../../renderer/src/stores/vault-store'

const DAY = 24 * 60 * 60 * 1000

function iso(daysAgo: number): string {
  return new Date(Date.now() - daysAgo * DAY).toISOString()
}

function item(overrides: Partial<CredentialItem> = {}): CredentialItem {
  return {
    passwordHistory: [],
    id: 'item-1',
    name: '',
    username: 'user@example.test',
    password: 'Str0ng-Passw0rd!',
    notes: '',
    isDefault: true,
    createdAt: iso(1),
    updatedAt: iso(1),
    ...overrides
  }
}

function credential(overrides: Partial<Credential> = {}): Credential {
  return {
    id: 'cred-1',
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
    createdAt: iso(10),
    updatedAt: iso(10),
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
      createdAt: iso(100),
      updatedAt: iso(1),
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    categories: [],
    tags: [],
    images: {},
    credentials
  }
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/vault/security']}>
      <Routes>
        <Route path="/vault/security" element={<SecurityAuditPage />} />
        <Route path="/vault/credentials/:credentialId" element={<div>credential-detail</div>} />
      </Routes>
    </MemoryRouter>
  )
}

afterEach(() => {
  useVaultStore.getState().clear()
})

describe('SecurityAuditPage', () => {
  it('按风险类型展示分类计数', () => {
    useVaultStore
      .getState()
      .setPayload(
        payload([
          credential({ id: 'cred-1', items: [item({ id: 'item-1', password: '123456' })] }),
          credential({ id: 'cred-2', items: [item({ id: 'item-2', password: '123456' })] })
        ])
      )
    renderPage()

    const summary = document.querySelector<HTMLElement>('.security-summary')
    if (!(summary instanceof HTMLElement)) throw new Error('summary not found')
    const weakCard = within(summary).getByText('弱密码').closest('.ant-card')
    const reusedCard = within(summary).getByText('重复密码').closest('.ant-card')
    expect(weakCard).not.toBeNull()
    expect(reusedCard).not.toBeNull()
    expect(within(weakCard as HTMLElement).getByText('2')).toBeInTheDocument()
    expect(within(reusedCard as HTMLElement).getByText('2')).toBeInTheDocument()
  })

  it('无风险时显示空态', () => {
    useVaultStore.getState().setPayload(payload([credential()]))
    renderPage()

    expect(screen.getByText('未发现风险项')).toBeInTheDocument()
  })

  it('点击风险项跳转到凭据详情', () => {
    useVaultStore
      .getState()
      .setPayload(
        payload([
          credential({ id: 'cred-1', name: '公司后台', items: [item({ password: '123456' })] })
        ])
      )
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: /公司后台/ }))

    expect(screen.getByText('credential-detail')).toBeInTheDocument()
  })

  it('不显示评分或风险等级', () => {
    useVaultStore
      .getState()
      .setPayload(payload([credential({ items: [item({ password: '123456' })] })]))
    renderPage()

    expect(screen.queryByText(/评分|总分|安全分/)).not.toBeInTheDocument()
    expect(screen.queryByText(/高风险|中风险|低风险/)).not.toBeInTheDocument()
  })

  it('大量风险项全部可浏览', () => {
    const credentials = Array.from({ length: 40 }, (_, index) =>
      credential({
        id: `cred-${index}`,
        name: `凭据 ${index}`,
        items: [item({ id: `item-${index}`, password: `12345${index}` })]
      })
    )
    useVaultStore.getState().setPayload(payload(credentials))
    renderPage()

    expect(document.querySelectorAll('.security-risk-row')).toHaveLength(40)
    expect(document.querySelector('.security-list')).not.toBeNull()
  })
})
