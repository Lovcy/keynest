import { Alert, Button, Input, List, Modal, Space, Typography } from 'antd'
import { useState } from 'react'
import type { TaxonomyFailureReason } from '../../stores/vault-store'
import { useVaultStore } from '../../stores/vault-store'

export interface TagManagerModalProps {
  open: boolean
  onClose: () => void
}

function failureMessage(reason: TaxonomyFailureReason): string {
  switch (reason) {
    case 'invalid':
      return '名称需为 1–32 个字符'
    case 'duplicate':
      return '名称已存在'
    case 'not-found':
      return '数据已不存在，请刷新后重试'
  }
}

export function TagManagerModal({ open, onClose }: TagManagerModalProps) {
  const payload = useVaultStore((state) => state.payload)
  const createTag = useVaultStore((state) => state.createTag)
  const renameTag = useVaultStore((state) => state.renameTag)
  const deleteTag = useVaultStore((state) => state.deleteTag)

  const [error, setError] = useState<string | null>(null)
  const [newTagName, setNewTagName] = useState('')
  const [renamingTagId, setRenamingTagId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [pendingDeleteTagId, setPendingDeleteTagId] = useState<string | null>(null)

  const tags = payload?.tags ?? []
  const credentials = payload?.credentials ?? []

  const pendingTag = tags.find((entry) => entry.id === pendingDeleteTagId)
  const tagAffectedCount = pendingTag
    ? credentials.filter((credential) => credential.tagIds.includes(pendingTag.id)).length
    : 0

  const handleCreateTag = (): void => {
    const result = createTag(newTagName)
    if (!result.ok) {
      setError(failureMessage(result.reason))
      return
    }
    setError(null)
    setNewTagName('')
  }

  const handleRenameTag = (id: string): void => {
    const result = renameTag(id, renameValue)
    if (!result.ok) {
      setError(failureMessage(result.reason))
      return
    }
    setError(null)
    setRenamingTagId(null)
    setRenameValue('')
  }

  const handleDeleteTag = (): void => {
    if (!pendingDeleteTagId) return
    const result = deleteTag(pendingDeleteTagId)
    if (!result.ok) {
      setError(failureMessage(result.reason))
      return
    }
    setError(null)
    setPendingDeleteTagId(null)
  }

  return (
    <Modal
      open={open}
      title="标签管理"
      width={680}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
    >
      {error ? <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} /> : null}

      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Space.Compact className="category-toolbar">
          <Input
            aria-label="新标签名称"
            value={newTagName}
            maxLength={32}
            placeholder="输入新标签名称"
            onChange={(event) => setNewTagName(event.target.value)}
          />
          <Button type="primary" onClick={handleCreateTag}>
            添加标签
          </Button>
        </Space.Compact>

        <List
          dataSource={tags}
          locale={{ emptyText: '暂无标签' }}
          renderItem={(tag) => (
            <List.Item
              actions={[
                <Button
                  key="rename"
                  type="text"
                  aria-label={`重命名标签 ${tag.name}`}
                  onClick={() => {
                    setRenamingTagId(tag.id)
                    setRenameValue(tag.name)
                    setError(null)
                  }}
                >
                  重命名
                </Button>,
                <Button
                  key="delete"
                  type="text"
                  danger
                  aria-label={`删除标签 ${tag.name}`}
                  onClick={() => setPendingDeleteTagId(tag.id)}
                >
                  删除
                </Button>
              ]}
            >
              {renamingTagId === tag.id ? (
                <Space>
                  <Input
                    aria-label="标签名称"
                    value={renameValue}
                    maxLength={32}
                    onChange={(event) => setRenameValue(event.target.value)}
                  />
                  <Button type="primary" size="small" onClick={() => handleRenameTag(tag.id)}>
                    保存
                  </Button>
                  <Button size="small" onClick={() => setRenamingTagId(null)}>
                    取消
                  </Button>
                </Space>
              ) : (
                <Space className="category-row-main">
                  <Typography.Text className="category-row-name">{tag.name}</Typography.Text>
                  <span className="category-row-count">
                    {credentials.filter((credential) => credential.tagIds.includes(tag.id)).length}{' '}
                    条凭据
                  </span>
                </Space>
              )}
            </List.Item>
          )}
        />
      </Space>

      <Modal
        open={pendingDeleteTagId !== null}
        title="删除标签"
        okText="删除"
        cancelText="取消"
        okButtonProps={{ danger: true }}
        onCancel={() => setPendingDeleteTagId(null)}
        onOk={handleDeleteTag}
      >
        该标签将从 {tagAffectedCount} 条凭据中移除，凭据本身不会删除。
      </Modal>
    </Modal>
  )
}
