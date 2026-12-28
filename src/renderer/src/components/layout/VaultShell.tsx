import {
  AppstoreOutlined,
  CloudUploadOutlined,
  DatabaseOutlined,
  DeleteOutlined,
  LockOutlined,
  PlusOutlined,
  PoweroffOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  SwapOutlined,
  TagsOutlined
} from '@ant-design/icons'
import { Alert, Button, Modal } from 'antd'
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { APP_NAME } from '@shared/constants'
import appIcon from '../../assets/icon.png'
import { TagManagerModal } from '../credentials/TagManagerModal'
import { CredentialFormDrawer } from '../credentials/CredentialFormDrawer'
import { TransferDialog } from '../transfer/TransferDialog'
import { useSessionStore } from '../../stores/session-store'
import { useUiStore } from '../../stores/ui-store'
import { flushVaultSave, useVaultStore } from '../../stores/vault-store'

function railLinkClass(active: boolean): string {
  return `vault-rail-link${active ? ' is-active' : ''}`
}

interface RailActionProps {
  icon: ReactNode
  children: ReactNode
  onClick: () => void
  className?: string
  disabled?: boolean
}

function RailAction({
  icon,
  children,
  onClick,
  className = '',
  disabled = false
}: RailActionProps) {
  return (
    <button
      type="button"
      className={`vault-rail-link ${className}`.trim()}
      disabled={disabled}
      onClick={onClick}
    >
      {icon}
      <span className="vault-rail-label">{children}</span>
    </button>
  )
}

/** 解锁后的工作台外壳：左侧操作栏 + 右侧内容，弹窗集中在同一处渲染。 */
export function VaultShell() {
  const navigate = useNavigate()
  const location = useLocation()
  const status = useSessionStore((state) => state.status)
  const vaultName = useSessionStore((state) => state.vaultName)
  const credentialFormOpen = useUiStore((state) => state.credentialFormOpen)
  const tagManagerOpen = useUiStore((state) => state.tagManagerOpen)
  const transferOpen = useUiStore((state) => state.transferOpen)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false)
  const workbenchActive =
    location.pathname === '/vault' || location.pathname.startsWith('/vault/credentials')

  useEffect(() => {
    if (status === 'welcome') navigate('/welcome', { replace: true })
    else if (status === 'locked') navigate('/locked', { replace: true })
  }, [status, navigate])

  const handleLock = async (): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }
    setError(null)
    setBusy(true)
    try {
      const result = await window.workbench.vault.lock({ reason: 'manual' })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      useUiStore.getState().closeOverlays()
      useVaultStore.getState().clear()
      useSessionStore.getState().markLocked('manual')
      navigate('/locked', { replace: true })
    } finally {
      setBusy(false)
    }
  }

  const handleClose = async (): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }
    setError(null)
    setBusy(true)
    try {
      // 先落盘未保存修改：关闭会立即清零主进程密钥，防抖窗口内的改动会随之丢失。
      await flushVaultSave()
      const saveError = useVaultStore.getState().saveError
      if (saveError) {
        setError(saveError.message)
        return
      }

      const result = await window.workbench.vault.close()
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      useUiStore.getState().closeOverlays()
      useVaultStore.getState().clear()
      useSessionStore.getState().resetToWelcome()
      navigate('/welcome', { replace: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="vault-layout">
      <aside className="vault-rail" aria-label="密码库操作">
        <div className="vault-rail-brand">
          <span className="vault-rail-mark">
            <img src={appIcon} alt="" aria-hidden="true" />
          </span>
          <span className="vault-rail-identity">
            <span className="vault-rail-name">{vaultName ?? APP_NAME}</span>
            <span className="vault-rail-hint">本地加密，离线可用</span>
          </span>
        </div>

        <Button
          type="primary"
          block
          icon={<PlusOutlined aria-hidden />}
          onClick={() => useUiStore.getState().openCredentialForm()}
        >
          添加凭据
        </Button>

        <nav className="vault-rail-nav" aria-label="密码库导航">
          <NavLink to="/vault" className={() => railLinkClass(workbenchActive)}>
            <AppstoreOutlined aria-hidden />
            <span className="vault-rail-label">工作台</span>
          </NavLink>
          <RailAction
            icon={<TagsOutlined aria-hidden />}
            onClick={() => useUiStore.getState().openTagManager()}
          >
            标签管理
          </RailAction>
          <RailAction
            icon={<SwapOutlined aria-hidden />}
            onClick={() => useUiStore.getState().openTransfer()}
          >
            导入 / 导出
          </RailAction>
          <RailAction
            icon={<DatabaseOutlined aria-hidden />}
            onClick={() => {
              useUiStore.getState().closeOverlays()
              navigate('/vaults')
            }}
          >
            切换密码库
          </RailAction>
          <NavLink to="/vault/security" className={({ isActive }) => railLinkClass(isActive)}>
            <SafetyCertificateOutlined aria-hidden />
            <span className="vault-rail-label">安全中心</span>
          </NavLink>
          <NavLink to="/vault/trash" className={({ isActive }) => railLinkClass(isActive)}>
            <DeleteOutlined aria-hidden />
            <span className="vault-rail-label">回收站</span>
          </NavLink>
          <NavLink to="/vault/backup" className={({ isActive }) => railLinkClass(isActive)}>
            <CloudUploadOutlined aria-hidden />
            <span className="vault-rail-label">备份中心</span>
          </NavLink>
        </nav>

        <div className="vault-rail-footer">
          <NavLink to="/vault/settings" className={({ isActive }) => railLinkClass(isActive)}>
            <SettingOutlined aria-hidden />
            <span className="vault-rail-label">设置</span>
          </NavLink>
          <RailAction
            icon={<LockOutlined aria-hidden />}
            disabled={busy}
            onClick={() => void handleLock()}
          >
            锁定
          </RailAction>
          <RailAction
            icon={<PoweroffOutlined aria-hidden />}
            className="is-danger"
            disabled={busy}
            onClick={() => setCloseConfirmOpen(true)}
          >
            关闭密码库
          </RailAction>
        </div>
      </aside>

      <div className="vault-main">
        {error ? (
          <div className="vault-main-alert">
            <Alert type="error" showIcon closable message={error} onClose={() => setError(null)} />
          </div>
        ) : null}
        <Outlet />
      </div>

      <CredentialFormDrawer
        open={credentialFormOpen}
        initial={null}
        onClose={() => useUiStore.getState().closeCredentialForm()}
      />
      <TagManagerModal
        open={tagManagerOpen}
        onClose={() => useUiStore.getState().closeTagManager()}
      />
      <TransferDialog open={transferOpen} onClose={() => useUiStore.getState().closeTransfer()} />

      <Modal
        open={closeConfirmOpen}
        title="关闭密码库"
        okText="关闭密码库"
        cancelText="取消"
        okButtonProps={{ danger: true, loading: busy }}
        onCancel={() => setCloseConfirmOpen(false)}
        onOk={() => {
          setCloseConfirmOpen(false)
          void handleClose()
        }}
      >
        关闭后将返回欢迎页，并清除本次会话的解锁状态。密码库文件不会被删除。确定关闭吗？
      </Modal>
    </div>
  )
}
