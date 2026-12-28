// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { OpenVaultPage } from '../../../renderer/src/routes/OpenVaultPage'
import { useSessionStore } from '../../../renderer/src/stores/session-store'

function renderPage(): void {
  render(
    <MemoryRouter initialEntries={['/open']}>
      <Routes>
        <Route path="/open" element={<OpenVaultPage />} />
        <Route path="/welcome" element={<div>welcome-page</div>} />
        <Route path="/vault" element={<div>vault-page</div>} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  useSessionStore.setState({
    status: 'welcome',
    filePath: null,
    vaultName: null,
    bootstrapped: true,
    lockReason: null,
    error: null,
    startupFallback: null
  })
})

describe('OpenVaultPage', () => {
  it('展示启动时上次密码库无法打开的提示', () => {
    useSessionStore.setState({
      error: '无法打开上次密码库，请重新选择密码库文件',
      startupFallback: 'open-vault'
    })

    renderPage()

    expect(screen.getByText('无法打开上次密码库，请重新选择密码库文件')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '选择密码库文件' })).toBeInTheDocument()
  })

  it('没有启动错误时不显示错误提示', () => {
    renderPage()

    expect(screen.queryByRole('alert')).toBeNull()
  })
})
