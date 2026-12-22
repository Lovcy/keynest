import { Alert, Button, Input, List, Modal, Space, Tabs, Tag, Typography } from 'antd'
import { useState } from 'react'
import type { TaxonomyFailureReason } from '../../stores/vault-store'
import { useVaultStore } from '../../stores/vault-store'

export interface CategoryTagManagerModalProps {
  open: boolean
  onClose: () => void
}

function failureMessage(reason: TaxonomyFailureReason): string {
  switch (reason) {
    case 'invalid':
      return '名称需为 1–32 个字符'
    case 'duplicate':
      return '名称已存在'
    case 'builtin':
      return '内置分类只能重命名，不能删除'
    case 'not-found':
      return '数据已不存在，请刷新后重试'
  }
}

export function CategoryTagManagerModal({ open, onClose }: CategoryTagManagerModalProps) {
  const payload = useVaultStore((state) => state.payload)
  const createCategory = useVaultStore((state) => state.createCategory)
  const renameCategory = useVaultStore((state) => state.renameCategory)
  const deleteCategory = useVaultStore((state) => state.deleteCategory)
  const createTag = useVaultStore((state) => state.createTag)
  const renameTag = useVaultStore((state) => state.renameTag)
  const deleteTag = useVaultStore((state) => state.deleteTag)

  const [error, setError] = useState<string | null>(null)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [newTagName, setNewTagName] = useState('')
  const [renamingCategoryId, setRenamingCategoryId] = useState<string | null>(null)
  const [renamingTagId, setRenamingTagId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [pendingDeleteCategoryId, setPendingDeleteCategoryId] = useState<string | null>(null)
  const [pendingDeleteTagId, setPendingDeleteTagId] = useState<string | null>(null)

  const categories = payload?.categories ?? []
  const tags = payload?.tags ?? []
  const credentials = payload?.credentials ?? []

  const pendingCategory = categories.find((entry) => entry.id === pendingDeleteCategoryId)
  const pendingTag = tags.find((entry) => entry.id === pendingDeleteTagId)
  const categoryAffectedCount = pendingCategory
    ? credentials.filter((credential) => credential.categoryId === pendingCategory.id).length
    : 0
  const tagAffectedCount = pendingTag
    ? credentials.filter((credential) => credential.tagIds.includes(pendingTag.id)).length
    : 0

  const handleCreateCategory = (): void => {
    const result = createCategory(newCategoryName)
    if (!result.ok) {
      setError(failureMessage(result.reason))
      return
    }
    setError(null)
    setNewCategoryName('')
  }

  const handleCreateTag = (): void => {
    const result = createTag(newTagName)
    if (!result.ok) {
      setError(failureMessage(result.reason))
      return
    }
    setError(null)
    setNewTagName('')
  }

  const handleRenameCategory = (id: string): void => {
    const result = renameCategory(id, renameValue)
    if (!result.ok) {
      setError(failureMessage(result.reason))
      return
    }
    setError(null)
    setRenamingCategoryId(null)
    setRenameValue('')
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

  const handleDeleteCategory = (): void => {
    if (!pendingDeleteCategoryId) return
    const result = deleteCategory(pendingDeleteCategoryId)
    if (!result.ok) {
      setError(failureMessage(result.reason))
      return
    }
    setError(null)
    setPendingDeleteCategoryId(null)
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
      title="分类与标签"
      width={680}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
    >
      {error ? <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} /> : null}

      <Tabs
        items={[
          {
            key: 'categories',
            label: '分类',
            children: (
              <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                <Space.Compact className="category-toolbar">
                  <Input
                    aria-label="新分类名称"
                    value={newCategoryName}
                    maxLength={32}
                    placeholder="输入新分类名称"
                    onChange={(event) => setNewCategoryName(event.target.value)}
                  />
                  <Button type="primary" onClick={handleCreateCategory}>
                    添加分类
                  </Button>
                </Space.Compact>

                <List
                  dataSource={categories}
                  locale={{ emptyText: '暂无分类' }}
                  renderItem={(category) => (
                    <List.Item
                      actions={[
                        <Button
                          key="rename"
                          type="text"
                          aria-label={`重命名分类 ${category.name}`}
                          onClick={() => {
                            setRenamingCategoryId(category.id)
                            setRenameValue(category.name)
                            setError(null)
                          }}
                        >
                          重命名
                        </Button>,
                        <Button
                          key="delete"
                          type="text"
                          danger
                          disabled={category.builtin}
                          aria-label={`删除分类 ${category.name}`}
                          onClick={() => setPendingDeleteCategoryId(category.id)}
                        >
                          删除
                        </Button>
                      ]}
                    >
                      {renamingCategoryId === category.id ? (
                        <Space>
                          <Input
                            aria-label="分类名称"
                            value={renameValue}
                            maxLength={32}
                            onChange={(event) => setRenameValue(event.target.value)}
                          />
                          <Button
                            type="primary"
                            size="small"
                            onClick={() => handleRenameCategory(category.id)}
                          >
                            保存
                          </Button>
                          <Button size="small" onClick={() => setRenamingCategoryId(null)}>
                            取消
                          </Button>
                        </Space>
                      ) : (
                        <Space className="category-row-main">
                          <Typography.Text className="category-row-name">
                            {category.name}
                          </Typography.Text>
                          {category.builtin ? <Tag>内置</Tag> : null}
                          <span className="category-row-count">
                            {
                              credentials.filter(
                                (credential) => credential.categoryId === category.id
                              ).length
                            }{' '}
                            条凭据
                          </span>
                        </Space>
                      )}
                    </List.Item>
                  )}
                />
              </Space>
            )
          },
          {
            key: 'tags',
            label: '标签',
            children: (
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
                          <Button
                            type="primary"
                            size="small"
                            onClick={() => handleRenameTag(tag.id)}
                          >
                            保存
                          </Button>
                          <Button size="small" onClick={() => setRenamingTagId(null)}>
                            取消
                          </Button>
                        </Space>
                      ) : (
                        <Space className="category-row-main">
                          <Typography.Text className="category-row-name">
                            {tag.name}
                          </Typography.Text>
                          <span className="category-row-count">
                            {
                              credentials.filter((credential) => credential.tagIds.includes(tag.id))
                                .length
                            }{' '}
                            条凭据
                          </span>
                        </Space>
                      )}
                    </List.Item>
                  )}
                />
              </Space>
            )
          }
        ]}
      />

      <Modal
        open={pendingDeleteCategoryId !== null}
        title="删除分类"
        okText="删除"
        cancelText="取消"
        okButtonProps={{ danger: true }}
        onCancel={() => setPendingDeleteCategoryId(null)}
        onOk={handleDeleteCategory}
      >
        该分类下的 {categoryAffectedCount} 条凭据将变为未分类，凭据本身不会删除。
      </Modal>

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
