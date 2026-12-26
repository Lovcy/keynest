import { DeleteOutlined, RollbackOutlined } from '@ant-design/icons'
import { App, Button, Empty, Modal, Space, Typography } from 'antd'
import { useNavigate } from 'react-router-dom'
import type { TrashEntry } from '@shared/types/vault'
import { formatRelativeTime } from '../lib/format'
import { useVaultStore } from '../stores/vault-store'

function byDeletedAtDesc(a: TrashEntry, b: TrashEntry): number {
  return Date.parse(b.deletedAt) - Date.parse(a.deletedAt)
}

export function TrashPage() {
  const navigate = useNavigate()
  const payload = useVaultStore((state) => state.payload)
  const restoreTrashEntry = useVaultStore((state) => state.restoreTrashEntry)
  const purgeTrashEntry = useVaultStore((state) => state.purgeTrashEntry)
  const emptyTrash = useVaultStore((state) => state.emptyTrash)
  const { message } = App.useApp()
  const [modal, contextHolder] = Modal.useModal()

  const entries = [...(payload?.trash ?? [])].sort(byDeletedAtDesc)

  const handleRestore = (entry: TrashEntry): void => {
    if (restoreTrashEntry(entry.id)) {
      message.success(`已恢复「${entry.credential.name}」`)
    }
  }

  const handlePurge = (entry: TrashEntry): void => {
    modal.confirm({
      title: '永久删除这条凭据？',
      content: `「${entry.credential.name}」及其账号项、密码历史将被永久删除，无法恢复。`,
      okText: '永久删除',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: () => {
        purgeTrashEntry(entry.id)
        message.success('已永久删除')
      }
    })
  }

  const handleEmpty = (): void => {
    modal.confirm({
      title: '清空回收站？',
      content: `将永久删除回收站中的 ${entries.length} 条凭据，无法恢复。`,
      okText: '清空回收站',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: () => {
        emptyTrash()
        message.success('回收站已清空')
      }
    })
  }

  return (
    <main className="home-shell home-page trash-page">
      {contextHolder}
      <Space direction="vertical" size="large" style={{ width: '100%' }}>
        <header className="home-header">
          <div>
            <Typography.Title level={2} style={{ marginBottom: 4 }}>
              回收站
            </Typography.Title>
            <Typography.Text type="secondary">
              删除的凭据会保留在这里，可随时恢复；回收站不会自动清理。
            </Typography.Text>
          </div>
          {entries.length > 0 ? (
            <Button danger icon={<DeleteOutlined />} onClick={handleEmpty}>
              清空回收站
            </Button>
          ) : null}
        </header>

        {entries.length === 0 ? (
          <Empty description="回收站为空">
            <Button onClick={() => navigate('/vault')}>返回工作台</Button>
          </Empty>
        ) : (
          <div className="trash-list">
            {entries.map((entry) => (
              <div className="trash-row" key={entry.id}>
                <span className="trash-row-main">
                  <Typography.Text strong>{entry.credential.name}</Typography.Text>
                  <Typography.Text type="secondary" className="trash-row-meta">
                    删除于 {formatRelativeTime(entry.deletedAt)} · {entry.credential.items.length}{' '}
                    个账号项
                  </Typography.Text>
                </span>
                <Space className="trash-row-actions">
                  <Button
                    type="text"
                    size="small"
                    icon={<RollbackOutlined />}
                    aria-label={`恢复 ${entry.credential.name}`}
                    onClick={() => handleRestore(entry)}
                  >
                    恢复
                  </Button>
                  <Button
                    type="text"
                    size="small"
                    danger
                    icon={<DeleteOutlined />}
                    aria-label={`永久删除 ${entry.credential.name}`}
                    onClick={() => handlePurge(entry)}
                  >
                    永久删除
                  </Button>
                </Space>
              </div>
            ))}
          </div>
        )}
      </Space>
    </main>
  )
}
