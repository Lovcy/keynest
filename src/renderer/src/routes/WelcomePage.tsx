import { DeleteOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Space, Tooltip, Typography } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { APP_NAME } from '@shared/constants'
import { BrandMark } from '../components/layout/BrandMark'
import { useSessionStore } from '../stores/session-store'
import { useSettingsStore } from '../stores/settings-store'

function fileName(path: string): string {
  const parts = path.split(/[\\/]/)
  return parts[parts.length - 1] || path
}

export function WelcomePage() {
  const navigate = useNavigate()
  const recentVaults = useSettingsStore((state) => state.settings.recentVaults)
  const startupError = useSessionStore((state) => state.error)
  const [error, setError] = useState<string | null>(null)
  const [busyPath, setBusyPath] = useState<string | null>(null)

  const openRecent = async (path: string): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }
    setError(null)
    setBusyPath(path)
    try {
      const result = await window.workbench.vault.open({ path })
      if (!result.ok) {
        setError(`${result.error.message}，可从最近密码库移除该记录`)
        return
      }
      useSessionStore.getState().applySnapshot({
        status: 'locked',
        filePath: result.data.filePath,
        vaultName: null
      })
      navigate('/open')
    } finally {
      setBusyPath(null)
    }
  }

  const removeRecent = async (path: string): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }
    setError(null)
    setBusyPath(path)
    try {
      const result = await window.workbench.settings.forgetRecent({ path })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      useSettingsStore.getState().apply(result.data.settings)
    } finally {
      setBusyPath(null)
    }
  }

  return (
    <main className="auth-shell">
      <Card className="auth-card">
        <BrandMark />
        <Typography.Title level={2} className="auth-title">
          {APP_NAME}
        </Typography.Title>
        <Typography.Paragraph type="secondary" className="auth-description">
          无需部署、无需联网的个人凭据工作台。密码库以加密文件保存在本机，每个密码库独立使用主密码保护。
        </Typography.Paragraph>

        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Button type="primary" block size="large" onClick={() => navigate('/create')}>
            创建密码库
          </Button>
          <Button block size="large" onClick={() => navigate('/open')}>
            打开已有密码库
          </Button>
          <Button block size="large" onClick={() => navigate('/vaults')}>
            密码库管理
          </Button>
        </Space>

        {startupError ? (
          <Alert type="error" showIcon message={startupError} style={{ marginTop: 16 }} />
        ) : null}
        {error ? <Alert type="error" showIcon message={error} style={{ marginTop: 16 }} /> : null}

        {recentVaults.length > 0 ? (
          <section data-testid="recent-vaults" style={{ marginTop: 20 }}>
            <Typography.Title level={5}>最近密码库</Typography.Title>
            <Space direction="vertical" size="small" style={{ width: '100%' }}>
              {recentVaults.map((path) => {
                const name = fileName(path)
                return (
                  <div key={path} className="recent-vault-row">
                    <Button
                      type="link"
                      className="recent-vault-open"
                      loading={busyPath === path}
                      onClick={() => void openRecent(path)}
                    >
                      {name}
                    </Button>
                    <Typography.Text type="secondary" ellipsis className="recent-vault-path">
                      {path.slice(0, path.length - name.length - 1)}
                    </Typography.Text>
                    <div className="recent-vault-actions">
                      <Button
                        size="small"
                        className="recent-vault-use"
                        aria-label={`使用最近密码库 ${name}`}
                        autoInsertSpace={false}
                        loading={busyPath === path}
                        onClick={() => void openRecent(path)}
                      >
                        使用
                      </Button>
                      <Tooltip title="移除最近密码库">
                        <Button
                          danger
                          size="small"
                          className="recent-vault-remove"
                          aria-label={`移除最近密码库 ${name}`}
                          icon={<DeleteOutlined aria-hidden />}
                          onClick={() => void removeRecent(path)}
                        />
                      </Tooltip>
                    </div>
                  </div>
                )
              })}
            </Space>
          </section>
        ) : null}

        <Alert
          type="info"
          showIcon
          style={{ marginTop: 24 }}
          message="数据只保存在本机"
          description="应用不上传密码库内容，也不依赖服务器或数据库。请自行保管加密备份文件。"
        />
      </Card>
    </main>
  )
}
