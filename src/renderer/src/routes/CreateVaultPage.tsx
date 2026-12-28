import { Alert, Button, Card, Form, Input, Select, Space, Typography } from 'antd'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { AutoLockMinutes } from '@shared/types/vault'
import { BrandMark } from '../components/layout/BrandMark'
import { useSessionStore } from '../stores/session-store'
import { useVaultStore } from '../stores/vault-store'

interface CreateVaultValues {
  name: string
  password: string
  confirmPassword: string
  autoLockMinutes: AutoLockMinutes
}

const AUTO_LOCK_OPTIONS = [
  { value: 5, label: '5 分钟' },
  { value: 15, label: '15 分钟' },
  { value: 30, label: '30 分钟' },
  { value: 0, label: '从不自动锁定' }
]

export function CreateVaultPage() {
  const navigate = useNavigate()
  const [form] = Form.useForm<CreateVaultValues>()
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const status = useSessionStore((state) => state.status)

  useEffect(() => {
    if (status === 'locked') navigate('/locked', { replace: true })
    else if (status === 'unlocked') navigate('/vault', { replace: true })
  }, [status, navigate])

  const handleFinish = async (values: CreateVaultValues): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }

    setError(null)
    setSubmitting(true)
    try {
      const picked = await window.workbench.dialog.pickNewVaultPath({
        defaultName: values.name
      })
      if (!picked.ok) {
        setError(picked.error.message)
        return
      }
      if (!picked.data) return

      const created = await window.workbench.vault.create({
        path: picked.data.path,
        name: values.name,
        password: values.password,
        autoLockMinutes: values.autoLockMinutes
      })
      if (!created.ok) {
        setError(created.error.message)
        return
      }

      useSessionStore.getState().applySnapshot({
        status: 'unlocked',
        filePath: picked.data.path,
        vaultName: created.data.payload.vault.name
      })
      useVaultStore.getState().setPayload(created.data.payload)
      form.resetFields(['password', 'confirmPassword'])
      navigate('/vault', { replace: true })
    } finally {
      form.resetFields(['password', 'confirmPassword'])
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-shell">
      <Card className="auth-card">
        <BrandMark />
        <Typography.Title level={2} className="auth-title">
          创建密码库
        </Typography.Title>
        <Typography.Paragraph type="secondary" className="auth-description">
          密码库保存在本机，业务数据在写入磁盘前始终加密。
        </Typography.Paragraph>

        <Alert
          type="warning"
          showIcon
          message="主密码无法找回"
          description="忘记主密码将无法打开密码库或备份。请牢记主密码，并自行保存加密备份文件。"
          style={{ marginBottom: 20 }}
        />

        {error ? (
          <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />
        ) : null}

        <Form<CreateVaultValues>
          form={form}
          layout="vertical"
          initialValues={{ autoLockMinutes: 15 }}
          onFinish={(values) => void handleFinish(values)}
          autoComplete="off"
        >
          <Form.Item
            name="name"
            label="密码库名称"
            rules={[
              { required: true, message: '请输入密码库名称' },
              { max: 64, message: '名称最多 64 个字符' }
            ]}
          >
            <Input placeholder="例如：我的密码库" maxLength={64} />
          </Form.Item>

          <Form.Item
            name="password"
            label="主密码"
            rules={[
              { required: true, message: '请输入主密码' },
              { min: 8, message: '主密码至少 8 个字符' }
            ]}
          >
            <Input.Password placeholder="至少 8 个字符" autoComplete="new-password" />
          </Form.Item>

          <Form.Item
            name="confirmPassword"
            label="确认主密码"
            dependencies={['password']}
            rules={[
              { required: true, message: '请再次输入主密码' },
              ({ getFieldValue }) => ({
                validator(_rule, value: string) {
                  if (!value || getFieldValue('password') === value) return Promise.resolve()
                  return Promise.reject(new Error('两次输入的主密码不一致'))
                }
              })
            ]}
          >
            <Input.Password placeholder="再次输入主密码" autoComplete="new-password" />
          </Form.Item>

          <Form.Item name="autoLockMinutes" label="自动锁定">
            <Select options={AUTO_LOCK_OPTIONS} />
          </Form.Item>

          <Space direction="vertical" style={{ width: '100%' }}>
            <Button type="primary" htmlType="submit" block loading={submitting}>
              选择位置并创建
            </Button>
            <Button type="link" block onClick={() => navigate('/welcome')}>
              返回欢迎页
            </Button>
          </Space>
        </Form>
      </Card>
    </main>
  )
}
