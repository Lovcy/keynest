import { SafetyOutlined, SettingOutlined, SwapOutlined } from '@ant-design/icons'
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Input,
  Radio,
  Select,
  Space,
  Switch,
  Typography
} from 'antd'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getBackupStatus } from '@shared/backup-reminder'
import type { SettingsPatch } from '@shared/schemas/settings'
import type { ThemeMode } from '@shared/types/settings'
import type { AutoLockMinutes, ClipboardClearSeconds } from '@shared/types/vault'
import { useSessionStore } from '../stores/session-store'
import { useSettingsStore } from '../stores/settings-store'
import { useUiStore } from '../stores/ui-store'
import { useVaultStore } from '../stores/vault-store'
import { AboutCard } from '../components/settings/AboutCard'
import { ExtensionGuideCard } from '../components/settings/ExtensionGuideCard'

const AUTO_LOCK_OPTIONS = [
  { value: 5, label: '5 分钟' },
  { value: 15, label: '15 分钟' },
  { value: 30, label: '30 分钟' },
  { value: 0, label: '从不自动锁定' }
]

const CLIPBOARD_CLEAR_OPTIONS = [
  { value: 30, label: '30 秒' },
  { value: 60, label: '60 秒' },
  { value: 0, label: '从不自动清除' }
]

function formatLocalTime(value: string): string {
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}

function BackupStatusCard() {
  const payload = useVaultStore((state) => state.payload)

  if (!payload) {
    return (
      <Card title="备份状态">
        <Typography.Text type="secondary">密码库未解锁，无法读取备份状态。</Typography.Text>
      </Card>
    )
  }

  const status = getBackupStatus(payload)
  return (
    <Card title="备份状态">
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Descriptions column={1} size="small">
          <Descriptions.Item label="最近导出">
            {status.lastExportedAt ? formatLocalTime(status.lastExportedAt) : '从未导出'}
          </Descriptions.Item>
          <Descriptions.Item label="最近修改">
            {formatLocalTime(status.updatedAt)}
          </Descriptions.Item>
        </Descriptions>
        {status.hasUnbackedChanges ? (
          <Alert
            type="warning"
            showIcon
            message="存在未备份修改"
            description="当前修改尚未包含在最近一次加密导出中。"
          />
        ) : (
          <Alert type="success" showIcon message="当前修改已导出" />
        )}
      </Space>
    </Card>
  )
}

function VaultSettingsCard() {
  const navigate = useNavigate()
  const status = useSessionStore((state) => state.status)
  const payload = useVaultStore((state) => state.payload)
  const dirty = useVaultStore((state) => state.dirty)
  const lastSavedAt = useVaultStore((state) => state.lastSavedAt)
  const enabled = status === 'unlocked' && payload !== null

  const currentName = payload?.vault.name ?? ''
  const [nameInput, setNameInput] = useState(currentName)
  const [nameBusy, setNameBusy] = useState(false)
  const [nameError, setNameError] = useState<string | null>(null)
  const [nameSaved, setNameSaved] = useState(false)

  useEffect(() => {
    setNameInput(currentName)
  }, [currentName])

  useEffect(() => {
    if (!nameSaved) return
    const timer = setTimeout(() => setNameSaved(false), 2000)
    return () => clearTimeout(timer)
  }, [nameSaved])

  const handleRename = async (): Promise<void> => {
    if (!enabled || nameBusy) return
    setNameError(null)
    setNameSaved(false)
    if (nameInput.trim() === currentName) {
      setNameInput(currentName)
      return
    }
    setNameBusy(true)
    try {
      const result = await useVaultStore.getState().renameVault(nameInput)
      if (!result.ok) {
        setNameError(result.message)
        return
      }
      useSessionStore.getState().setVaultName(result.name)
      setNameInput(result.name)
      setNameSaved(true)
    } finally {
      setNameBusy(false)
    }
  }

  const autoLockMinutes = payload?.vault.settings.autoLockMinutes ?? 15
  const clipboardClearSeconds = payload?.vault.settings.clipboardClearSeconds ?? 30

  const updateSettings = (
    patch: Partial<{
      autoLockMinutes: AutoLockMinutes
      clipboardClearSeconds: ClipboardClearSeconds
    }>
  ): void => {
    if (!enabled) return
    useVaultStore.getState().updatePayload((current) => ({
      ...current,
      vault: {
        ...current.vault,
        settings: { ...current.vault.settings, ...patch }
      }
    }))
  }

  return (
    <Card
      title={
        <Space>
          <SafetyOutlined />
          密码库安全设置
        </Space>
      }
    >
      <Space direction="vertical" size="middle" style={{ width: '100%', maxWidth: 360 }}>
        {enabled ? null : (
          <Typography.Text type="secondary">密码库未解锁，安全设置不可编辑。</Typography.Text>
        )}

        <Space direction="vertical" size="small">
          <Typography.Text strong>密码库名称</Typography.Text>
          <Space wrap>
            <Input
              aria-label="密码库名称"
              value={nameInput}
              disabled={!enabled || nameBusy}
              onChange={(event) => {
                setNameInput(event.target.value)
                setNameError(null)
                setNameSaved(false)
              }}
            />
            <Button loading={nameBusy} disabled={!enabled} onClick={() => void handleRename()}>
              保存名称
            </Button>
          </Space>
          {nameError ? <Alert type="error" showIcon message={nameError} /> : null}
          {nameSaved ? <Alert type="success" showIcon message="名称已更新" /> : null}
          <Button type="link" onClick={() => navigate('/vaults')}>
            密码库管理
          </Button>
        </Space>

        <Space direction="vertical" size="small">
          <Typography.Text strong>自动锁定</Typography.Text>
          <Select<AutoLockMinutes>
            aria-label="自动锁定"
            value={autoLockMinutes}
            options={AUTO_LOCK_OPTIONS}
            disabled={!enabled}
            onChange={(value) => updateSettings({ autoLockMinutes: value })}
          />
        </Space>

        {autoLockMinutes === 0 ? (
          <Alert
            type="warning"
            showIcon
            message="关闭自动锁定后，密码库会一直保持解锁，离开设备时存在泄露风险。"
          />
        ) : null}

        <Space direction="vertical" size="small">
          <Typography.Text strong>剪贴板自动清除</Typography.Text>
          <Select<ClipboardClearSeconds>
            aria-label="剪贴板自动清除"
            value={clipboardClearSeconds}
            options={CLIPBOARD_CLEAR_OPTIONS}
            disabled={!enabled}
            onChange={(value) => updateSettings({ clipboardClearSeconds: value })}
          />
        </Space>

        {clipboardClearSeconds === 0 ? (
          <Alert
            type="warning"
            showIcon
            message="关闭剪贴板自动清除后，复制的内容会一直保留在系统剪贴板，存在泄露风险。"
          />
        ) : null}

        <Typography.Text type="secondary">
          修改会随当前密码库保存，并在保存成功后立即影响本次会话。
        </Typography.Text>
        <Typography.Text className="settings-status">
          {dirty ? '修改待保存…' : lastSavedAt ? '已保存' : '当前没有待保存的修改'}
        </Typography.Text>
      </Space>
    </Card>
  )
}

function AppSettingsCard() {
  const settings = useSettingsStore((state) => state.settings)
  const error = useSettingsStore((state) => state.error)
  const update = useSettingsStore((state) => state.update)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (!saved) return
    const timer = setTimeout(() => setSaved(false), 2000)
    return () => clearTimeout(timer)
  }, [saved])

  const apply = async (patch: SettingsPatch): Promise<void> => {
    setBusy(true)
    try {
      const ok = await update(patch)
      if (ok) setSaved(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card
      title={
        <Space>
          <SettingOutlined />
          应用设置
        </Space>
      }
    >
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Space direction="vertical" size="small">
          <Typography.Text strong>主题</Typography.Text>
          <Radio.Group
            name="app-theme"
            aria-label="主题"
            value={settings.theme}
            disabled={busy}
            onChange={(event) => void apply({ theme: event.target.value as ThemeMode })}
          >
            <Radio.Button value="light">浅色</Radio.Button>
            <Radio.Button value="dark">深色</Radio.Button>
            <Radio.Button value="system">跟随系统</Radio.Button>
          </Radio.Group>
          <Typography.Text type="secondary">跟随系统会随操作系统深浅色实时切换。</Typography.Text>
        </Space>

        <Space size="middle" wrap>
          <Switch
            aria-label="启动时打开上次密码库"
            checked={settings.openLastVaultOnStart}
            disabled={busy}
            onChange={(checked) => void apply({ openLastVaultOnStart: checked })}
          />
          <Typography.Text>启动时打开上次密码库</Typography.Text>
        </Space>

        <Space size="middle" wrap>
          <Switch
            aria-label="显示备份提醒"
            checked={settings.backupReminderEnabled}
            disabled={busy}
            onChange={(checked) => void apply({ backupReminderEnabled: checked })}
          />
          <Typography.Text>在首页显示备份提醒</Typography.Text>
        </Space>

        <Space size="middle" wrap>
          <Switch
            aria-label="自动备份"
            checked={settings.autoBackupEnabled}
            disabled={busy}
            onChange={(checked) => void apply({ autoBackupEnabled: checked })}
          />
          <Typography.Text>保存后自动在密码库目录生成加密备份</Typography.Text>
        </Space>

        {settings.autoBackupEnabled ? (
          <Typography.Text type="secondary">
            自动备份在保存后延迟 5 分钟触发，每个密码库最多保留 5 份，可在备份中心查看与恢复。
          </Typography.Text>
        ) : (
          <Typography.Text type="secondary">
            自动备份已关闭，仍可在备份中心手动生成备份。
          </Typography.Text>
        )}

        <Space size="middle" wrap>
          <Switch
            aria-label="关闭窗口时最小化到托盘"
            checked={settings.closeToTray}
            disabled={busy}
            onChange={(checked) => void apply({ closeToTray: checked })}
          />
          <Typography.Text>关闭窗口时最小化到托盘</Typography.Text>
        </Space>

        {settings.closeToTray ? (
          <Typography.Text type="secondary">
            关闭窗口后程序继续运行，密码库保持当前状态；可从托盘图标恢复窗口、锁定或退出。
          </Typography.Text>
        ) : (
          <Typography.Text type="secondary">
            关闭窗口将直接退出程序，并清除剪贴板中的密码与会话密钥。
          </Typography.Text>
        )}

        {error ? <Alert type="error" showIcon message={error} /> : null}
        {saved ? <Typography.Text className="settings-saved">设置已保存</Typography.Text> : null}
      </Space>
    </Card>
  )
}

function ChangePasswordCard() {
  const status = useSessionStore((state) => state.status)
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const handleSubmit = async (): Promise<void> => {
    if (oldPassword === '') {
      setError('请输入当前主密码')
      return
    }
    if (newPassword.length < 8) {
      setError('新主密码至少需要 8 个字符')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('两次输入的新密码不一致')
      return
    }
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }

    setError(null)
    setSuccess(false)
    setBusy(true)
    try {
      const result = await window.workbench.vault.changePassword({ oldPassword, newPassword })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setSuccess(true)
      setOldPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card
      title={
        <Space>
          <SafetyOutlined />
          密码库安全
        </Space>
      }
    >
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
          修改主密码会更新当前文件的 KEK 与 salt，并在成功后锁定当前会话；请使用新密码重新解锁。
        </Typography.Paragraph>
        <Space direction="vertical" size="small" style={{ width: '100%', maxWidth: 360 }}>
          <Input.Password
            aria-label="当前主密码"
            placeholder="当前主密码"
            value={oldPassword}
            onChange={(event) => setOldPassword(event.target.value)}
          />
          <Input.Password
            aria-label="新主密码"
            placeholder="新主密码（至少 8 个字符）"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
          <Input.Password
            aria-label="确认新主密码"
            placeholder="再次输入新主密码"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
        </Space>
        {error ? <Alert type="error" showIcon message={error} /> : null}
        {success ? <Alert type="success" showIcon message="主密码已更新" /> : null}
        <Button
          type="primary"
          loading={busy}
          disabled={status !== 'unlocked'}
          onClick={() => void handleSubmit()}
        >
          修改主密码
        </Button>
      </Space>
    </Card>
  )
}

export function SettingsPage() {
  const navigate = useNavigate()
  const status = useSessionStore((state) => state.status)
  const openTransfer = useUiStore((state) => state.openTransfer)

  useEffect(() => {
    if (status === 'welcome') navigate('/welcome', { replace: true })
    else if (status === 'locked') navigate('/locked', { replace: true })
  }, [status, navigate])

  return (
    <main className="home-shell settings-page">
      <Space direction="vertical" size="large" style={{ width: '100%' }}>
        <header className="home-header">
          <div>
            <Typography.Title level={2} style={{ marginBottom: 4 }}>
              设置
            </Typography.Title>
            <Typography.Text type="secondary">密码库安全、导入导出与应用偏好。</Typography.Text>
          </div>
        </header>

        <Card
          title={
            <Space>
              <SwapOutlined />
              导入导出
            </Space>
          }
        >
          <Space direction="vertical" size="middle">
            <Typography.Text type="secondary">
              加密导出完整密码库，或从备份文件覆盖、合并导入。导入前会自动创建备份。
            </Typography.Text>
            {status === 'unlocked' ? (
              <Button icon={<SwapOutlined />} onClick={openTransfer}>
                打开导入导出
              </Button>
            ) : (
              <Typography.Text type="secondary">密码库未解锁，导入导出不可用。</Typography.Text>
            )}
          </Space>
        </Card>

        <ChangePasswordCard />

        <VaultSettingsCard />

        <BackupStatusCard />

        <AppSettingsCard />

        <ExtensionGuideCard />

        <AboutCard />
      </Space>
    </main>
  )
}
