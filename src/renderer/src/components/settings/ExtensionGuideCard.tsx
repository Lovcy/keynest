import { GlobalOutlined, ReloadOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Descriptions, Space, Tag, Typography } from 'antd'
import { useCallback, useEffect, useState } from 'react'
import type { ExtensionInfo } from '@shared/types/ipc'

function RegistrationTag({ registered }: { registered: boolean }) {
  return <Tag color={registered ? 'success' : 'warning'}>{registered ? '已注册' : '未注册'}</Tag>
}

/**
 * 设置页的浏览器扩展安装引导。
 *
 * 只读取随应用分发的扩展目录与桥接注册状态，不包含任何凭据内容。
 */
export function ExtensionGuideCard() {
  const [info, setInfo] = useState<ExtensionInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (): Promise<void> => {
    const api = window.workbench?.extension
    if (!api) {
      setLoading(false)
      setError('应用接口不可用')
      return
    }
    setLoading(true)
    try {
      const result = await api.getInfo()
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setError(null)
      setInfo(result.data)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const handleReveal = async (): Promise<void> => {
    const api = window.workbench?.extension
    if (!api) return
    const result = await api.reveal()
    if (!result.ok) setError(result.error.message)
  }

  return (
    <Card
      title={
        <Space>
          <GlobalOutlined />
          浏览器扩展
        </Space>
      }
      extra={
        <Button
          size="small"
          icon={<ReloadOutlined />}
          loading={loading}
          onClick={() => void load()}
        >
          刷新
        </Button>
      }
    >
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Alert
          type="info"
          showIcon
          message="在登录页手动填充凭据"
          description="扩展不会自动填充，也不会提交表单。使用前请保持钥匣运行，并解锁密码库。"
        />

        {error ? <Alert type="error" showIcon message={error} /> : null}

        {info ? (
          <>
            <Descriptions column={1} size="small" bordered>
              <Descriptions.Item label="状态">
                <Tag color={info.available ? 'success' : 'warning'}>
                  {info.available ? '可用' : '不可用'}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="扩展目录">
                <Typography.Text code copyable={{ text: info.extensionDir }}>
                  {info.extensionDir}
                </Typography.Text>
              </Descriptions.Item>
              <Descriptions.Item label="扩展 ID">
                <Typography.Text code>{info.extensionId}</Typography.Text>
              </Descriptions.Item>
              <Descriptions.Item label="Chrome 桥接">
                <RegistrationTag registered={info.hostRegistered.chrome} />
              </Descriptions.Item>
              <Descriptions.Item label="Edge 桥接">
                <RegistrationTag registered={info.hostRegistered.edge} />
              </Descriptions.Item>
            </Descriptions>

            {!info.available ? (
              <Alert
                type="warning"
                showIcon
                message="未找到扩展目录"
                description="请重新安装钥匣；源码开发时先执行 npm run build:extension 再打包。"
              />
            ) : null}

            <Space wrap>
              <Button type="primary" disabled={!info.available} onClick={() => void handleReveal()}>
                打开扩展目录
              </Button>
            </Space>

            <Typography.Title level={5} style={{ marginBottom: 0 }}>
              安装步骤
            </Typography.Title>
            <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
              1. 在地址栏打开 chrome://extensions（Edge 为 edge://extensions）。
              <br />
              2. 开启「开发者模式」。
              <br />
              3. 点击「加载已解压的扩展程序」，选择上方的扩展目录。
              <br />
              4. 在工具栏固定「钥匣 KeyNest」，在登录页点击图标即可填充。
            </Typography.Paragraph>

            <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
              不要修改扩展目录中 manifest.json 的 key 字段，否则扩展 ID 会变化，桥接会拒绝连接。
              桥接显示未注册时，请重新启动钥匣或重新安装。
            </Typography.Paragraph>
          </>
        ) : null}
      </Space>
    </Card>
  )
}
