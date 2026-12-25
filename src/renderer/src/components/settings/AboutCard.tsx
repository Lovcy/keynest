import { InfoCircleOutlined } from '@ant-design/icons'
import { Alert, Card, Descriptions, Space, Tag, Typography } from 'antd'
import { useEffect, useState } from 'react'
import type { ExtensionInfo } from '@shared/types/ipc'
import { useSettingsStore } from '../../stores/settings-store'

/**
 * 设置页「关于」卡片：显示应用版本与扩展版本，并标出两者是否一致。
 *
 * 扩展版本由构建时从 package.json 注入 manifest，正常情况下与应用版本相同；
 * 不一致通常意味着扩展目录被替换成了旧构建。
 */
export function AboutCard() {
  const appVersion = useSettingsStore((state) => state.appVersion)
  const [extension, setExtension] = useState<ExtensionInfo | null>(null)

  useEffect(() => {
    let disposed = false

    const load = async (): Promise<void> => {
      const api = window.workbench?.extension
      if (!api) return
      const result = await api.getInfo()
      if (disposed || !result.ok) return
      setExtension(result.data)
    }

    void load()

    return () => {
      disposed = true
    }
  }, [])

  const extensionVersion = extension?.version ?? null
  const mismatch =
    appVersion !== null && extensionVersion !== null && appVersion !== extensionVersion

  return (
    <Card
      title={
        <Space>
          <InfoCircleOutlined />
          关于
        </Space>
      }
    >
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Descriptions column={1} size="small" bordered>
          <Descriptions.Item label="应用版本">
            <Typography.Text code data-testid="about-app-version">
              {appVersion ?? '未知'}
            </Typography.Text>
          </Descriptions.Item>
          <Descriptions.Item label="扩展版本">
            {extensionVersion === null ? (
              <Typography.Text type="secondary" data-testid="about-extension-version">
                未检测到扩展
              </Typography.Text>
            ) : (
              <Typography.Text code data-testid="about-extension-version">
                {extensionVersion}
              </Typography.Text>
            )}
          </Descriptions.Item>
          <Descriptions.Item label="版本状态">
            {mismatch ? (
              <Tag color="error" data-testid="about-version-status">
                不一致
              </Tag>
            ) : extensionVersion === null ? (
              <Tag data-testid="about-version-status">未检测到扩展</Tag>
            ) : (
              <Tag color="success" data-testid="about-version-status">
                一致
              </Tag>
            )}
          </Descriptions.Item>
        </Descriptions>

        {mismatch ? (
          <Alert
            type="warning"
            showIcon
            message="应用版本与扩展版本不一致"
            description="扩展目录可能是旧构建。请重新安装钥匣，并在 chrome://extensions 中点击扩展的「重新加载」。"
          />
        ) : null}
      </Space>
    </Card>
  )
}
