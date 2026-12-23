import { Alert, Button, Card, Form, Input, Space, Typography } from 'antd'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BrandMark } from '../components/layout/BrandMark'
import { useSessionStore } from '../stores/session-store'
import { useVaultStore } from '../stores/vault-store'

interface UnlockValues {
  password: string
}

export function OpenVaultPage() {
  const navigate = useNavigate()
  const [form] = Form.useForm<UnlockValues>()
  const status = useSessionStore((state) => state.status)
  const sessionFilePath = useSessionStore((state) => state.filePath)
  const startupError = useSessionStore((state) => state.error)
  const [filePath, setFilePath] = useState<string | null>(
    status === 'locked' ? sessionFilePath : null
  )
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const displayedError = error ?? startupError

  useEffect(() => {
    if (status === 'unlocked') navigate('/vault', { replace: true })
  }, [status, navigate])

  const selectFile = async (): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      const picked = await window.workbench.dialog.pickVault()
      if (!picked.ok) {
        setError(picked.error.message)
        return
      }
      if (!picked.data) return

      const opened = await window.workbench.vault.open({ path: picked.data.path })
      if (!opened.ok) {
        setError(opened.error.message)
        return
      }
      setFilePath(opened.data.filePath)
      useSessionStore.getState().applySnapshot({
        status: 'locked',
        filePath: opened.data.filePath,
        vaultName: null
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleUnlock = async (values: UnlockValues): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }
    if (!filePath) {
      setError('请先选择密码库文件')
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

  return (
    <main className="auth-shell">
      <Card className="auth-card">
        <BrandMark />
        <Typography.Title level={2} className="auth-title">
          打开密码库
        </Typography.Title>
        <Typography.Paragraph type="secondary" className="auth-description">
          选择本机的 .vault 文件并输入主密码。密码错误或文件损坏使用统一提示，不透露细节。
        </Typography.Paragraph>

        {displayedError ? (
          <Alert type="error" showIcon message={displayedError} style={{ marginBottom: 16 }} />
        ) : null}

        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <div>
            <Button block loading={submitting && !filePath} onClick={() => void selectFile()}>
              选择密码库文件
            </Button>
            {filePath ? (
              <Typography.Paragraph type="secondary" ellipsis style={{ marginTop: 8 }}>
                已选择：{filePath}
              </Typography.Paragraph>
            ) : null}
          </div>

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
              <Input.Password placeholder="输入主密码" autoComplete="current-password" />
            </Form.Item>

            <Button
              type="primary"
              htmlType="submit"
              block
              loading={submitting && Boolean(filePath)}
              disabled={!filePath}
            >
              解锁密码库
            </Button>
          </Form>

          <Button type="link" block onClick={() => navigate('/welcome')}>
            返回欢迎页
          </Button>
        </Space>
      </Card>
    </main>
  )
}
