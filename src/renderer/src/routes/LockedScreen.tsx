import { Alert, Button, Card, Form, Input, Space, Typography } from 'antd'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BrandMark } from '../components/layout/BrandMark'
import { useSessionStore } from '../stores/session-store'
import { useVaultStore } from '../stores/vault-store'

interface UnlockValues {
  password: string
}

function fileName(path: string | null): string | null {
  if (!path) return null
  const parts = path.split(/[\\/]/)
  return parts[parts.length - 1] || path
}

export function LockedScreen() {
  const navigate = useNavigate()
  const [form] = Form.useForm<UnlockValues>()
  const status = useSessionStore((state) => state.status)
  const filePath = useSessionStore((state) => state.filePath)
  const vaultName = useSessionStore((state) => state.vaultName)
  const lockReason = useSessionStore((state) => state.lockReason)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (status === 'welcome') navigate('/welcome', { replace: true })
    else if (status === 'unlocked') navigate('/vault', { replace: true })
  }, [status, navigate])

  const handleUnlock = async (values: UnlockValues): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }

    setError(null)
    setSubmitting(true)
    try {
      const unlocked = await window.workbench.vault.unlock({ password: values.password })
      if (!unlocked.ok) {
        setError(unlocked.error.message)
        return
      }
      if (!filePath) {
        setError('会话文件丢失，请重新打开密码库')
        return
      }

      useSessionStore.getState().applySnapshot({
        status: 'unlocked',
        filePath,
        vaultName: unlocked.data.payload.vault.name
      })
      useVaultStore.getState().setPayload(unlocked.data.payload)
      navigate('/vault', { replace: true })
    } finally {
      form.resetFields(['password'])
      setSubmitting(false)
    }
  }

  const handleClose = async (): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      const result = await window.workbench.vault.close()
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      useVaultStore.getState().clear()
      useSessionStore.getState().resetToWelcome()
      navigate('/welcome', { replace: true })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-shell">
      <Card className="auth-card">
        <BrandMark />
        <Typography.Title level={2} className="auth-title">
          密码库已锁定
        </Typography.Title>
        {lockReason === 'password-changed' ? (
          <Alert
            type="success"
            showIcon
            message="主密码已修改，请使用新主密码解锁"
            style={{ marginBottom: 20 }}
          />
        ) : null}
        <Alert
          type="info"
          showIcon
          message="锁定期间不加载任何凭据数据"
          description={
            vaultName
              ? `当前密码库：${vaultName}`
              : fileName(filePath)
                ? `当前密码库文件：${fileName(filePath)}`
                : '请重新输入主密码解锁。'
          }
          style={{ marginBottom: 20 }}
        />

        {error ? (
          <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />
        ) : null}

        <Form<UnlockValues>
          form={form}
          layout="vertical"
          onFinish={(values) => void handleUnlock(values)}
          autoComplete="off"
        >
          <Form.Item
            name="password"
            label="主密码"
            rules={[{ required: true, message: '请输入主密码' }]}
          >
            <Input.Password placeholder="输入主密码" autoComplete="current-password" autoFocus />
          </Form.Item>

          <Space direction="vertical" style={{ width: '100%' }}>
            <Button type="primary" htmlType="submit" block loading={submitting}>
              解锁密码库
            </Button>
            <Button type="link" block onClick={() => void handleClose()}>
              关闭密码库
            </Button>
            <Button type="link" block onClick={() => navigate('/vaults')}>
              切换密码库
            </Button>
          </Space>
        </Form>
      </Card>
    </main>
  )
}
