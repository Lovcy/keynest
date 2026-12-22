import { FolderOpenOutlined } from '@ant-design/icons'
import { Alert, Button, Input, Radio, Space, Typography } from 'antd'
import { useState } from 'react'
import type { ExportVaultInput } from '@shared/types/ipc'
import { useVaultStore } from '../../stores/vault-store'

type PasswordMode = 'custom' | 'master'

export function ExportPanel() {
  const payload = useVaultStore((state) => state.payload)
  const updatePayload = useVaultStore((state) => state.updatePayload)
  const [targetPath, setTargetPath] = useState<string | null>(null)
  const [passwordMode, setPasswordMode] = useState<PasswordMode>('custom')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exported, setExported] = useState(false)

  const choosePath = async (): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }
    setError(null)
    const result = await window.workbench.dialog.pickExportPath({
      defaultName: payload?.vault.name ?? '密码库'
    })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    if (result.data) setTargetPath(result.data.path)
  }

  const handleExport = async (): Promise<void> => {
    if (!payload) {
      setError('当前密码库未解锁')
      return
    }
    if (!targetPath) {
      setError('请先选择保存位置')
      return
    }
    if (passwordMode === 'custom') {
      if (password.length < 8) {
        setError('导出密码至少需要 8 个字符')
        return
      }
      if (password !== confirmPassword) {
        setError('两次输入的导出密码不一致')
        return
      }
    } else if (password === '') {
      setError('请输入当前主密码')
      return
    }
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }

    setError(null)
    setExported(false)
    setBusy(true)
    try {
      const input: ExportVaultInput = {
        payload,
        targetPath,
        exportPassword: password,
        passwordMode
      }
      const result = await window.workbench.vault.exportVault(input)
      if (!result.ok) {
        setError(result.error.message)
        return
      }

      const exportedAt = result.data.exportedAt
      updatePayload((current) => ({
        ...current,
        vault: { ...current.vault, lastExportedAt: exportedAt }
      }))
      setExported(true)
      setPassword('')
      setConfirmPassword('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }} className="transfer-panel">
      <Alert
        type="warning"
        showIcon
        message="导出文件包含全部敏感信息"
        description="即使已加密，也不应放入公开共享目录或发送给不可信人员。"
      />

      <Typography.Text className="transfer-format-note">
        导出格式为应用专用的加密 .vault
        文件，包含凭据、账号项、图片、分类与标签；文件只能由本应用导入。
      </Typography.Text>

      <Space wrap>
        <Button icon={<FolderOpenOutlined />} onClick={() => void choosePath()}>
          选择保存位置
        </Button>
        {targetPath ? (
          <Typography.Text code copyable={{ text: targetPath }}>
            {targetPath}
          </Typography.Text>
        ) : (
          <Typography.Text type="secondary">尚未选择保存位置</Typography.Text>
        )}
      </Space>

      <Radio.Group
        name="export-password-mode"
        value={passwordMode}
        onChange={(event) => setPasswordMode(event.target.value as PasswordMode)}
      >
        <Space direction="vertical">
          <Radio value="custom">自定义导出密码</Radio>
          <Radio value="master">使用当前主密码</Radio>
        </Space>
      </Radio.Group>

      {passwordMode === 'custom' ? (
        <Space direction="vertical" size="small" style={{ width: '100%' }}>
          <Input.Password
            aria-label="导出密码"
            placeholder="至少 8 个字符"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <Input.Password
            aria-label="确认导出密码"
            placeholder="再次输入导出密码"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
        </Space>
      ) : (
        <Input.Password
          aria-label="当前主密码"
          placeholder="重新输入当前主密码以确认导出"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      )}

      {error ? <Alert type="error" showIcon message={error} /> : null}
      {exported ? (
        <Alert
          type="success"
          showIcon
          message="导出成功"
          description={
            targetPath
              ? `已保存到 ${targetPath}。请妥善保管导出文件，并在安全位置保留备份。`
              : '请妥善保管导出文件，并在安全位置保留备份。'
          }
        />
      ) : null}

      <Button type="primary" loading={busy} onClick={() => void handleExport()}>
        开始导出
      </Button>
    </Space>
  )
}
