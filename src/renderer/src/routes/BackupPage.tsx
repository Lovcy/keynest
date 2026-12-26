import { CloudUploadOutlined, RollbackOutlined, SafetyCertificateOutlined } from '@ant-design/icons'
import { App, Button, Empty, Input, Modal, Space, Tag, Typography } from 'antd'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { BackupInfo, BackupStats } from '@shared/types/backup'
import { formatBytes, formatRelativeTime } from '../lib/format'
import { useSettingsStore } from '../stores/settings-store'
import { useVaultStore } from '../stores/vault-store'

type VerifyState = 'unknown' | 'passed' | 'failed'

const VERIFY_LABEL: Record<VerifyState, string> = {
  unknown: '未校验',
  passed: '已通过',
  failed: '校验失败'
}

const VERIFY_COLOR: Record<VerifyState, 'default' | 'success' | 'error'> = {
  unknown: 'default',
  passed: 'success',
  failed: 'error'
}

function formatLocalTime(value: string): string {
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}

function statsText(stats: BackupStats): string {
  return `${stats.credentials} 条凭据 · ${stats.items} 个账号项 · ${stats.images} 张图片`
}

export function BackupPage() {
  const navigate = useNavigate()
  const autoBackupEnabled = useSettingsStore((state) => state.settings.autoBackupEnabled)
  const applyImportedPayload = useVaultStore((state) => state.applyImportedPayload)
  const { message } = App.useApp()

  const [backups, setBackups] = useState<BackupInfo[]>([])
  const [creating, setCreating] = useState(false)
  const [verifyStates, setVerifyStates] = useState<Record<string, VerifyState>>({})

  const [verifyTarget, setVerifyTarget] = useState<BackupInfo | null>(null)
  const [verifyPassword, setVerifyPassword] = useState('')
  const [verifyBusy, setVerifyBusy] = useState(false)
  const [verifyError, setVerifyError] = useState<string | null>(null)
  const [verifySummary, setVerifySummary] = useState<BackupStats | null>(null)

  const [restoreTarget, setRestoreTarget] = useState<BackupInfo | null>(null)
  const [restorePassword, setRestorePassword] = useState('')
  const [restoreBusy, setRestoreBusy] = useState(false)
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const [restoreSummary, setRestoreSummary] = useState<BackupStats | null>(null)

  const refresh = useCallback(async (): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) return
    const result = await window.workbench.backup.list()
    if (result.ok) setBackups(result.data)
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const handleCreate = async (): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      message.error('应用接口不可用')
      return
    }
    setCreating(true)
    try {
      const result = await window.workbench.backup.create()
      if (!result.ok) {
        message.error(result.error.message)
        return
      }
      message.success('已生成备份')
      await refresh()
    } finally {
      setCreating(false)
    }
  }

  const openVerify = (backup: BackupInfo): void => {
    setVerifyTarget(backup)
    setVerifyPassword('')
    setVerifyError(null)
    setVerifySummary(null)
  }

  const handleVerify = async (): Promise<void> => {
    if (!verifyTarget) return
    if (typeof window === 'undefined' || !window.workbench) {
      setVerifyError('应用接口不可用')
      return
    }
    if (verifyPassword === '') {
      setVerifyError('请输入备份密码')
      return
    }
    setVerifyBusy(true)
    setVerifyError(null)
    try {
      const result = await window.workbench.backup.verify({
        path: verifyTarget.path,
        password: verifyPassword
      })
      if (!result.ok) {
        setVerifySummary(null)
        setVerifyError(result.error.message)
        setVerifyStates((current) => ({ ...current, [verifyTarget.path]: 'failed' }))
        return
      }
      setVerifySummary(result.data.stats)
      setVerifyStates((current) => ({ ...current, [verifyTarget.path]: 'passed' }))
      setVerifyPassword('')
    } finally {
      setVerifyBusy(false)
    }
  }

  const openRestore = (backup: BackupInfo): void => {
    setRestoreTarget(backup)
    setRestorePassword('')
    setRestoreError(null)
    setRestoreSummary(null)
  }

  const handleRestoreVerify = async (): Promise<void> => {
    if (!restoreTarget) return
    if (typeof window === 'undefined' || !window.workbench) {
      setRestoreError('应用接口不可用')
      return
    }
    if (restorePassword === '') {
      setRestoreError('请输入备份密码')
      return
    }
    setRestoreBusy(true)
    setRestoreError(null)
    try {
      const result = await window.workbench.backup.verify({
        path: restoreTarget.path,
        password: restorePassword
      })
      if (!result.ok) {
        setRestoreSummary(null)
        setRestoreError(result.error.message)
        return
      }
      setRestoreSummary(result.data.stats)
    } finally {
      setRestoreBusy(false)
    }
  }

  const handleRestoreConfirm = async (): Promise<void> => {
    if (!restoreTarget) return
    if (typeof window === 'undefined' || !window.workbench) {
      setRestoreError('应用接口不可用')
      return
    }
    setRestoreBusy(true)
    setRestoreError(null)
    try {
      const result = await window.workbench.backup.restore({
        path: restoreTarget.path,
        password: restorePassword
      })
      if (!result.ok) {
        setRestoreError(result.error.message)
        return
      }
      applyImportedPayload(result.data.payload, new Date().toISOString())
      setRestoreTarget(null)
      message.success('已从备份恢复密码库')
      await refresh()
    } finally {
      setRestoreBusy(false)
    }
  }

  const closeVerify = (): void => {
    setVerifyTarget(null)
    setVerifyPassword('')
    setVerifyError(null)
    setVerifySummary(null)
  }

  const closeRestore = (): void => {
    setRestoreTarget(null)
    setRestorePassword('')
    setRestoreError(null)
    setRestoreSummary(null)
  }

  return (
    <main className="home-shell home-page backup-page">
      <Space direction="vertical" size="large" style={{ width: '100%' }}>
        <header className="home-header">
          <div>
            <Typography.Title level={2} style={{ marginBottom: 4 }}>
              备份中心
            </Typography.Title>
            <Typography.Text type="secondary">
              备份与密码库同目录保存，只保留最近 5 份；备份文件本身仍是加密的。
            </Typography.Text>
          </div>
          <Button
            type="primary"
            icon={<CloudUploadOutlined />}
            loading={creating}
            onClick={() => void handleCreate()}
          >
            立即备份
          </Button>
        </header>

        <Typography.Text type="secondary" className="backup-auto-hint">
          {autoBackupEnabled
            ? '自动备份已开启：保存后延迟 5 分钟生成备份，可在设置中关闭。'
            : '自动备份已关闭：仅手动生成的备份会出现在这里。'}
        </Typography.Text>

        {backups.length === 0 ? (
          <Empty description="还没有备份">
            <Space>
              <Button onClick={() => void handleCreate()}>立即备份</Button>
              <Button onClick={() => navigate('/vault')}>返回工作台</Button>
            </Space>
          </Empty>
        ) : (
          <div className="backup-list">
            {backups.map((backup) => {
              const state = verifyStates[backup.path] ?? 'unknown'
              return (
                <div className="backup-row" key={backup.path}>
                  <span className="backup-row-main">
                    <Typography.Text strong>{formatLocalTime(backup.createdAt)}</Typography.Text>
                    <Typography.Text type="secondary" className="backup-row-meta">
                      {formatRelativeTime(backup.createdAt)} · {formatBytes(backup.size)}
                    </Typography.Text>
                  </span>
                  <Space className="backup-row-actions">
                    <Tag color={VERIFY_COLOR[state]}>{VERIFY_LABEL[state]}</Tag>
                    <Button
                      type="text"
                      size="small"
                      icon={<SafetyCertificateOutlined />}
                      aria-label={`验证 ${formatLocalTime(backup.createdAt)} 的备份`}
                      onClick={() => openVerify(backup)}
                    >
                      验证
                    </Button>
                    <Button
                      type="text"
                      size="small"
                      danger
                      icon={<RollbackOutlined />}
                      aria-label={`恢复 ${formatLocalTime(backup.createdAt)} 的备份`}
                      onClick={() => openRestore(backup)}
                    >
                      恢复
                    </Button>
                  </Space>
                </div>
              )
            })}
          </div>
        )}
      </Space>

      <Modal
        open={verifyTarget !== null}
        title="验证备份"
        okText="验证"
        cancelText="关闭"
        confirmLoading={verifyBusy}
        onCancel={closeVerify}
        onOk={() => void handleVerify()}
        okButtonProps={{ disabled: verifyPassword === '' }}
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Typography.Text type="secondary">
            备份时间 {verifyTarget ? formatLocalTime(verifyTarget.createdAt) : ''}
          </Typography.Text>
          <Input.Password
            aria-label="备份密码"
            placeholder="备份密码（当前主密码）"
            value={verifyPassword}
            onChange={(event) => setVerifyPassword(event.target.value)}
          />
          {verifyError ? <Typography.Text type="danger">{verifyError}</Typography.Text> : null}
          {verifySummary ? (
            <Typography.Text>备份内容：{statsText(verifySummary)}</Typography.Text>
          ) : null}
        </Space>
      </Modal>

      <Modal
        open={restoreTarget !== null}
        title="从备份恢复"
        okText={restoreSummary ? '确认恢复' : '验证备份'}
        cancelText="取消"
        confirmLoading={restoreBusy}
        okButtonProps={{
          danger: true,
          disabled: restoreSummary === null && restorePassword === ''
        }}
        onCancel={closeRestore}
        onOk={() => void (restoreSummary ? handleRestoreConfirm() : handleRestoreVerify())}
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Typography.Text type="secondary">
            目标密码库：当前密码库 · 备份时间{' '}
            {restoreTarget ? formatLocalTime(restoreTarget.createdAt) : ''}
          </Typography.Text>
          {restoreSummary ? (
            <Typography.Text>
              备份内容：{statsText(restoreSummary)}。恢复会覆盖当前密码库，覆盖前会自动生成一份
              pre-restore 备份。
            </Typography.Text>
          ) : (
            <Input.Password
              aria-label="恢复密码"
              placeholder="备份密码（当前主密码）"
              value={restorePassword}
              onChange={(event) => setRestorePassword(event.target.value)}
            />
          )}
          {restoreError ? <Typography.Text type="danger">{restoreError}</Typography.Text> : null}
        </Space>
      </Modal>
    </main>
  )
}
