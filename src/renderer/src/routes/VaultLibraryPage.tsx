import {
  DeleteOutlined,
  EditOutlined,
  FolderOpenOutlined,
  PlusOutlined,
  SwapOutlined
} from '@ant-design/icons'
import { Alert, Button, Card, Empty, Input, List, Modal, Space, Tag, Typography } from 'antd'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { VaultLibraryEntry } from '@shared/types/settings'
import { useSessionStore } from '../stores/session-store'
import { useSettingsStore } from '../stores/settings-store'
import { useUiStore } from '../stores/ui-store'
import { flushVaultSave, useVaultStore } from '../stores/vault-store'

function fileName(path: string): string {
  const parts = path.split(/[\\/]/)
  return parts[parts.length - 1] || path
}

function directoryName(path: string): string {
  const parts = path.split(/[\\/]/)
  parts.pop()
  return parts.join('/') || path
}

function formatTime(value: string | null): string {
  if (!value) return '尚未打开'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '尚未打开'
  return date.toLocaleString('zh-CN', { hour12: false })
}

/**
 * 显示名优先级：本地别名 → 已解锁时的密码库名称 → 文件名。
 * 未解锁且无别名时只显示文件名，不尝试解密。
 */
function displayName(
  entry: VaultLibraryEntry,
  currentPath: string | null,
  currentName: string | null
): string {
  if (entry.alias) return entry.alias
  if (currentPath && currentPath === entry.path && currentName) return currentName
  return fileName(entry.path)
}

export function VaultLibraryPage() {
  const navigate = useNavigate()
  const status = useSessionStore((state) => state.status)
  const currentPath = useSessionStore((state) => state.filePath)
  const currentName = useSessionStore((state) => state.vaultName)
  const vaultLibrary = useSessionStore((state) => state.vaultLibrary)
  const [error, setError] = useState<string | null>(null)
  const [busyPath, setBusyPath] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [renaming, setRenaming] = useState<VaultLibraryEntry | null>(null)
  const [renameValue, setRenameValue] = useState('')

  const isActive = (path: string): boolean =>
    Boolean(currentPath) && currentPath === path && status !== 'welcome'

  const entries = useMemo(
    () =>
      [...vaultLibrary].sort((left, right) => {
        const leftAt = left.lastOpenedAt ? Date.parse(left.lastOpenedAt) : Number.NEGATIVE_INFINITY
        const rightAt = right.lastOpenedAt
          ? Date.parse(right.lastOpenedAt)
          : Number.NEGATIVE_INFINITY
        return rightAt - leftAt
      }),
    [vaultLibrary]
  )

  useEffect(() => {
    void useSessionStore.getState().loadVaultLibrary()
  }, [])

  const refreshLibrary = async (): Promise<void> => {
    await useSessionStore.getState().loadVaultLibrary()
  }

  /** 落盘当前库；失败时返回 false 并显示固定错误。 */
  const persistCurrentVault = async (): Promise<boolean> => {
    await flushVaultSave()
    const saveError = useVaultStore.getState().saveError
    if (saveError) {
      setError(saveError.message)
      return false
    }
    return true
  }

  const resetRendererState = (): void => {
    useVaultStore.getState().clear()
    useUiStore.getState().resetFilters()
    useUiStore.getState().closeOverlays()
  }

  /** 切换流程：落盘 → 关闭当前库 → 打开目标库 → 进入锁定页。 */
  const switchTo = async (path: string): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }
    setError(null)
    setBusyPath(path)
    try {
      if (!(await persistCurrentVault())) return

      const closed = await window.workbench.vault.close()
      if (!closed.ok) {
        setError(closed.error.message)
        return
      }
      resetRendererState()

      const opened = await window.workbench.vault.open({ path })
      if (!opened.ok) {
        setError(opened.error.message)
        useSessionStore.getState().resetToWelcome()
        navigate('/welcome', { replace: true })
        return
      }

      useSessionStore.getState().applySnapshot({
        status: 'locked',
        filePath: opened.data.filePath,
        vaultName: null
      })
      await refreshLibrary()
      navigate('/open', { replace: true })
    } finally {
      setBusyPath(null)
    }
  }

  /** 创建新库前同样要先关闭当前库，否则主进程会因解锁态拒绝创建。 */
  const startCreate = async (): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }
    setError(null)
    setCreating(true)
    try {
      if (!(await persistCurrentVault())) return

      const closed = await window.workbench.vault.close()
      if (!closed.ok) {
        setError(closed.error.message)
        return
      }
      resetRendererState()
      useSessionStore.getState().resetToWelcome()
      navigate('/create', { replace: true })
    } finally {
      setCreating(false)
    }
  }

  const pickAndOpen = async (): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }
    setError(null)
    try {
      const picked = await window.workbench.dialog.pickVault()
      if (!picked.ok) {
        setError(picked.error.message)
        return
      }
      if (!picked.data) return

      const added = await window.workbench.vault.libraryAdd({ path: picked.data.path })
      if (!added.ok) {
        setError(added.error.message)
        return
      }
      useSessionStore.getState().setVaultLibrary(added.data.vaultLibrary)
      await switchTo(picked.data.path)
    } finally {
      setBusyPath(null)
    }
  }

  const submitRename = async (): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }
    if (!renaming) return
    setError(null)
    try {
      const result = await window.workbench.vault.libraryRename({
        path: renaming.path,
        alias: renameValue
      })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      useSessionStore.getState().setVaultLibrary(result.data.vaultLibrary)
      setRenaming(null)
      setRenameValue('')
    } finally {
      setBusyPath(null)
    }
  }

  const confirmRemove = (entry: VaultLibraryEntry): void => {
    Modal.confirm({
      title: '从清单移除密码库',
      content: `将把「${displayName(entry, currentPath, currentName)}」从清单移除。磁盘上的 .vault 文件、备份与安全备份都不会被删除。`,
      okText: '移除',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: async () => {
        if (typeof window === 'undefined' || !window.workbench) return
        setError(null)
        setBusyPath(entry.path)
        try {
          if (isActive(entry.path)) {
            if (!(await persistCurrentVault())) return
            const closed = await window.workbench.vault.close()
            if (!closed.ok) {
              setError(closed.error.message)
              return
            }
            resetRendererState()
            useSessionStore.getState().resetToWelcome()
          }

          const removed = await window.workbench.vault.libraryRemove({ path: entry.path })
          if (!removed.ok) {
            setError(removed.error.message)
            return
          }
          useSessionStore.getState().setVaultLibrary(removed.data.vaultLibrary)
        } finally {
          setBusyPath(null)
        }
      }
    })
  }

  const revealEntry = async (entry: VaultLibraryEntry): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }
    setError(null)
    const result = await window.workbench.vault.revealPath({ path: entry.path })
    if (!result.ok) setError(result.error.message)
  }

  const openSettings = (): void => {
    useSettingsStore.getState().reset()
    navigate(status === 'unlocked' ? '/vault/settings' : '/welcome', { replace: true })
  }

  return (
    <main className="auth-shell">
      <Card className="auth-card auth-card--wide">
        <Typography.Title level={2} className="auth-title">
          密码库管理
        </Typography.Title>
        <Typography.Paragraph type="secondary" className="auth-description">
          每个密码库是独立的加密文件，拥有各自的主密码与密钥。切换会先保存当前库的修改，再清除当前库的解锁状态。
        </Typography.Paragraph>

        <Space style={{ width: '100%', marginBottom: 16 }}>
          <Button
            type="primary"
            icon={<PlusOutlined aria-hidden />}
            loading={creating}
            onClick={() => void startCreate()}
          >
            创建密码库
          </Button>
          <Button onClick={() => void pickAndOpen()}>打开已有密码库</Button>
          <Button type="link" onClick={openSettings}>
            返回
          </Button>
        </Space>

        {error ? (
          <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />
        ) : null}

        {entries.length === 0 ? (
          <Empty description="还没有登记任何密码库" />
        ) : (
          <List
            data-testid="vault-library-list"
            dataSource={entries}
            renderItem={(entry) => {
              const active = isActive(entry.path)
              return (
                <List.Item key={entry.path} className="vault-library-row">
                  <div className="vault-library-main">
                    <div className="vault-library-title">
                      <span>{displayName(entry, currentPath, currentName)}</span>
                      {active ? <Tag color="green">当前</Tag> : null}
                    </div>
                    <div className="vault-library-path">{entry.path}</div>
                    <div className="vault-library-time">
                      最近打开：{formatTime(entry.lastOpenedAt)}
                    </div>
                  </div>
                  <div className="vault-library-actions">
                    <Button
                      type="link"
                      size="small"
                      icon={<SwapOutlined aria-hidden />}
                      loading={busyPath === entry.path}
                      disabled={active}
                      onClick={() => void switchTo(entry.path)}
                    >
                      {active ? '当前库' : '切换'}
                    </Button>
                    <Button
                      type="link"
                      size="small"
                      icon={<EditOutlined aria-hidden />}
                      onClick={() => {
                        setRenaming(entry)
                        setRenameValue(entry.alias ?? '')
                      }}
                    >
                      重命名
                    </Button>
                    <Button
                      type="link"
                      size="small"
                      icon={<FolderOpenOutlined aria-hidden />}
                      onClick={() => void revealEntry(entry)}
                    >
                      所在文件夹
                    </Button>
                    <Button
                      type="link"
                      danger
                      size="small"
                      icon={<DeleteOutlined aria-hidden />}
                      onClick={() => confirmRemove(entry)}
                    >
                      移除
                    </Button>
                  </div>
                </List.Item>
              )
            }}
          />
        )}

        <Alert
          type="info"
          showIcon
          style={{ marginTop: 20 }}
          message="清单只保存路径与别名"
          description="密码库清单只记录文件路径、你设置的别名与时间戳，不包含任何凭据内容。移除清单记录不会删除磁盘上的文件。"
        />
      </Card>

      <Modal
        open={renaming !== null}
        title="重命名密码库"
        okText="保存"
        cancelText="取消"
        okButtonProps={{ loading: busyPath === renaming?.path }}
        onCancel={() => {
          setRenaming(null)
          setRenameValue('')
        }}
        onOk={() => void submitRename()}
      >
        <Typography.Paragraph type="secondary">
          别名只保存在本机，用于在未解锁时识别密码库，不会修改磁盘上的文件名。
        </Typography.Paragraph>
        <Input
          value={renameValue}
          maxLength={64}
          placeholder="例如：工作"
          onChange={(event) => setRenameValue(event.target.value)}
          onPressEnter={() => void submitRename()}
        />
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          当前路径：{renaming ? directoryName(renaming.path) : ''}
        </Typography.Text>
      </Modal>
    </main>
  )
}
