import { CloudUploadOutlined, RollbackOutlined, SafetyCertificateOutlined } from '@ant-design/icons'
import { App, Button, Empty, Input, Modal, Space, Switch, Tag, Typography } from 'antd'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type {
  AutoBackupStatus,
  BackupInfo,
  BackupStats,
  BackupVaultRelation
} from '@shared/types/backup'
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

/** 免密关系标注：只说明备份与当前密码库文件的异同，不涉及任何凭据内容。 */
const RELATION_LABEL: Record<BackupVaultRelation, string> = {
  identical: '与当前库一致',
  changed: '备份后有修改',
  foreign: '非当前库备份',
  unknown: '无法比较'
}

const RELATION_COLOR: Record<BackupVaultRelation, 'default' | 'success' | 'warning'> = {
  identical: 'success',
  changed: 'warning',
  foreign: 'default',
  unknown: 'default'
}

function formatLocalTime(value: string): string {
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}

function formatDelay(delayMs: number): string {
  if (!Number.isFinite(delayMs) || delayMs <= 0) return '0 分钟'
  if (delayMs % 60_000 === 0) return `${delayMs / 60_000} 分钟`
  return `${Math.max(1, Math.round(delayMs / 1_000))} 秒`
}

function statsText(stats: BackupStats): string {
  return `${stats.credentials} 条凭据 · ${stats.items} 个账号项 · ${stats.images} 张图片`
}

export function BackupPage() {
  const navigate = useNavigate()
  const autoBackupEnabled = useSettingsStore((state) => state.settings.autoBackupEnabled)
  const updateSettings = useSettingsStore((state) => state.update)
  const applyImportedPayload = useVaultStore((state) => state.applyImportedPayload)
  const { message } = App.useApp()

  const [backups, setBackups] = useState<BackupInfo[]>([])
  const [autoBackup, setAutoBackup] = useState<AutoBackupStatus | null>(null)
  const [creating, setCreating] = useState(false)
  const [togglingAutoBackup, setTogglingAutoBackup] = useState(false)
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
    if (!result.ok) return
    setBackups(result.data.backups)
    setAutoBackup(result.data.autoBackup)
  }, [])

  useEffect(() => {
    void refresh()
    // 排队中的备份可能在页面停留期间生成，窗口重新获得焦点时再拉取一次。
    const onFocus = (): void => void refresh()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refresh])

  const handleToggleAutoBackup = async (checked: boolean): Promise<void> => {
    setTogglingAutoBackup(true)
    try {
      const ok = await updateSettings({ autoBackupEnabled: checked })
      if (!ok) {
        message.error(useSettingsStore.getState().error ?? '自动备份设置保存失败')
        return
      }
      // 开关变化后刷新，让「下次备份时间」与主进程的实际调度状态一致。
      await refresh()
    } finally {
      setTogglingAutoBackup(false)
    }
  }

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

        <div className="backup-auto">
          <Space size="middle" wrap>
            <Switch
              aria-label="自动备份"
              checked={autoBackupEnabled}
              disabled={togglingAutoBackup}
              onChange={(checked) => void handleToggleAutoBackup(checked)}
            />
            <Typography.Text strong>自动备份</Typography.Text>
          </Space>
          <Typography.Text type="secondary" className="backup-auto-hint">
            {autoBackupEnabled
              ? '自动备份已开启：保存密码库后自动生成一份备份，可随时在上方关闭。'
              : '自动备份已关闭：保存密码库后不再自动生成备份，仍可手动「立即备份」。'}
          </Typography.Text>
          {autoBackupEnabled && autoBackup ? (
            <Typography.Text type="secondary" className="backup-auto-hint">
              {`触发规则：每次保存后延迟 ${formatDelay(autoBackup.delayMs)}生成备份，连续保存会重新计时。`}
              {autoBackup.nextRunAt
                ? ` 下次备份：${formatLocalTime(autoBackup.nextRunAt)}。`
                : ' 当前没有排队中的自动备份。'}
            </Typography.Text>
          ) : null}
        </div>

        {backups.length === 0 ? (
          <Empty description="还没有备份">
            <Space>
              <Button onClick={() => void handleCreate()}>立即备份</Button>
              <Button onClick={() => navigate('/vault')}>返回工作台</Button>
            </Space>
          </Empty>
        ) : (
          <>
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
                      <Tag color={RELATION_COLOR[backup.relation]}>
                        {RELATION_LABEL[backup.relation]}
                      </Tag>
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
            <Typography.Text type="secondary" className="backup-auto-hint">
              关系标注按备份文件与当前密码库文件逐字节比较得出，不需要输入主密码；「备份后有修改」表示备份生成后密码库被保存过。
            </Typography.Text>
          </>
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
