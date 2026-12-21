import {
  Alert,
  Button,
  Card,
  Checkbox,
  Divider,
  Drawer,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Typography
} from 'antd'
import { useEffect, useMemo, useState } from 'react'
import {
  CREDENTIAL_TYPE_FIELDS,
  CREDENTIAL_TYPE_LABELS,
  CREDENTIAL_TYPES,
  getDiscardedTypeFields,
  getItemDisplayName,
  normalizeDefaultItems,
  pruneTypeFields
} from '@shared/credentials'
import { isValidTaxonomyName, normalizeTaxonomyName, sanitizeTaxonomyName } from '@shared/taxonomy'
import type {
  Category,
  Credential,
  CredentialItem,
  CredentialType,
  ImageAsset,
  Tag
} from '@shared/types/vault'
import { normalizeOptionalUrl } from '@shared/url'
import { useVaultStore } from '../../stores/vault-store'
import { CredentialImagePicker } from './CredentialImagePicker'

export interface CredentialFormDrawerProps {
  open: boolean
  initial: Credential | null
  onClose: () => void
}

const EMPTY_CATEGORIES: Category[] = []
const EMPTY_TAGS: Tag[] = []
const EMPTY_IMAGES: Record<string, ImageAsset> = {}

function nowIso(): string {
  return new Date().toISOString()
}

function createDraft(): Credential {
  const now = nowIso()
  return {
    id: crypto.randomUUID(),
    name: '',
    type: 'website',
    url: '',
    typeFields: {},
    imageId: null,
    categoryId: null,
    tagIds: [],
    notes: '',
    favorite: false,
    pinned: false,
    items: [],
    createdAt: now,
    updatedAt: now,
    lastUsedAt: null
  }
}

function createItem(): CredentialItem {
  const now = nowIso()
  return {
    id: crypto.randomUUID(),
    name: '',
    username: '',
    password: '',
    notes: '',
    isDefault: false,
    createdAt: now,
    updatedAt: now
  }
}

function resolveTagNames(
  names: string[],
  existingTags: Tag[]
): { tagIds: string[]; newTagNames: string[] } {
  const existingByName = new Map(
    existingTags.map((tag) => [normalizeTaxonomyName(tag.name), tag.id])
  )
  const tagIds: string[] = []
  const newTagNames: string[] = []

  for (const rawName of names) {
    const name = sanitizeTaxonomyName(rawName)
    if (!isValidTaxonomyName(name)) continue
    const key = normalizeTaxonomyName(name)
    const existingId = existingByName.get(key)
    if (existingId) {
      if (!tagIds.includes(existingId)) tagIds.push(existingId)
    } else if (!newTagNames.some((entry) => normalizeTaxonomyName(entry) === key)) {
      newTagNames.push(name)
    }
  }

  return { tagIds, newTagNames }
}

export function CredentialFormDrawer({ open, initial, onClose }: CredentialFormDrawerProps) {
  const payload = useVaultStore((state) => state.payload)
  const saveError = useVaultStore((state) => state.saveError)
  const addCredential = useVaultStore((state) => state.addCredential)
  const updateCredential = useVaultStore((state) => state.updateCredential)

  const categories = payload?.categories ?? EMPTY_CATEGORIES
  const tags = payload?.tags ?? EMPTY_TAGS
  const images = payload?.images ?? EMPTY_IMAGES

  const [draft, setDraft] = useState<Credential | null>(null)
  const [tagNames, setTagNames] = useState<string[]>([])
  const [imageAsset, setImageAsset] = useState<ImageAsset | null>(null)
  const [hiddenItemIds, setHiddenItemIds] = useState<Set<string>>(new Set())
  const [pendingType, setPendingType] = useState<CredentialType | null>(null)
  const [pendingRemoveItemId, setPendingRemoveItemId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
      setDraft(null)
      setTagNames([])
      setImageAsset(null)
      setHiddenItemIds(new Set())
      setPendingType(null)
      setPendingRemoveItemId(null)
      setError(null)
      return
    }

    const base = initial ? structuredClone(initial) : createDraft()
    const tagNameList = base.tagIds
      .map((tagId) => tags.find((tag) => tag.id === tagId)?.name ?? '')
      .filter((name) => name !== '')
    setDraft(base)
    setTagNames(tagNameList)
    setImageAsset(null)
    setHiddenItemIds(new Set())
    setPendingType(null)
    setPendingRemoveItemId(null)
    setError(null)
  }, [open, initial, tags])

  const currentImage = imageAsset ?? (draft?.imageId ? (images[draft.imageId] ?? null) : null)
  const defaultItemId = draft?.items.find((item) => item.isDefault)?.id ?? ''
  const discardedFields = useMemo(
    () => (pendingType && draft ? getDiscardedTypeFields(pendingType, draft.typeFields) : []),
    [pendingType, draft]
  )

  const updateDraft = (updater: (current: Credential) => Credential): void => {
    setDraft((current) => (current ? updater(current) : current))
  }

  const updateTypeField = (key: string, value: string): void => {
    updateDraft((current) => ({
      ...current,
      typeFields: { ...current.typeFields, [key]: value }
    }))
  }

  const applyType = (nextType: CredentialType): void => {
    updateDraft((current) => ({
      ...current,
      type: nextType,
      typeFields: pruneTypeFields(nextType, current.typeFields)
    }))
  }

  const handleTypeChange = (nextType: CredentialType): void => {
    if (!draft || nextType === draft.type) return
    if (getDiscardedTypeFields(nextType, draft.typeFields).length > 0) {
      setPendingType(nextType)
      return
    }
    applyType(nextType)
  }

  const handleTagNamesChange = (values: string[]): void => {
    const unique: string[] = []
    for (const rawName of values) {
      const name = sanitizeTaxonomyName(rawName)
      if (!isValidTaxonomyName(name)) continue
      if (!unique.some((entry) => normalizeTaxonomyName(entry) === normalizeTaxonomyName(name))) {
        unique.push(name)
      }
    }
    if (unique.length > 20) {
      setError('每条凭据最多 20 个标签')
      return
    }
    setError(null)
    setTagNames(unique)
  }

  const updateItem = (itemId: string, patch: Partial<CredentialItem>): void => {
    updateDraft((current) => ({
      ...current,
      items: current.items.map((item) =>
        item.id === itemId ? { ...item, ...patch, updatedAt: nowIso() } : item
      )
    }))
  }

  const addItem = (): void => {
    updateDraft((current) =>
      current.items.length >= 200
        ? current
        : { ...current, items: [...current.items, createItem()] }
    )
  }

  const removeItem = (): void => {
    if (!pendingRemoveItemId) return
    updateDraft((current) => ({
      ...current,
      items: current.items.filter((item) => item.id !== pendingRemoveItemId)
    }))
    setHiddenItemIds((current) => {
      const next = new Set(current)
      next.delete(pendingRemoveItemId)
      return next
    })
    setPendingRemoveItemId(null)
  }

  const handleSave = (): void => {
    if (!draft) return
    setError(null)

    const name = draft.name.trim()
    if (name.length < 1) {
      setError('请输入凭据名称')
      return
    }
    if (name.length > 100) {
      setError('凭据名称不能超过 100 个字符')
      return
    }

    const url = normalizeOptionalUrl(draft.url)
    if (url === null) {
      setError('网址格式不正确，仅支持 HTTP/HTTPS')
      return
    }

    const resolvedTags = resolveTagNames(tagNames, tags)
    if (resolvedTags.tagIds.length + resolvedTags.newTagNames.length > 20) {
      setError('每条凭据最多 20 个标签')
      return
    }

    const credential: Credential = {
      ...draft,
      name,
      url,
      typeFields: pruneTypeFields(draft.type, draft.typeFields),
      items: normalizeDefaultItems(draft.items),
      tagIds: resolvedTags.tagIds,
      imageId: imageAsset ? imageAsset.id : draft.imageId,
      updatedAt: nowIso()
    }

    const saved = initial
      ? updateCredential(credential, {
          imageAsset,
          newTagNames: resolvedTags.newTagNames
        })
      : addCredential(credential, {
          imageAsset,
          newTagNames: resolvedTags.newTagNames
        })

    if (!saved) {
      setError('保存失败，请检查标签数量或数据后重试')
      return
    }
    onClose()
  }

  const typeFieldDefinitions = draft ? CREDENTIAL_TYPE_FIELDS[draft.type] : []

  return (
    <Drawer
      open={open}
      title={initial ? '编辑凭据' : '添加凭据'}
      width={680}
      onClose={onClose}
      destroyOnHidden
      footer={
        <Space style={{ float: 'right' }}>
          <Button onClick={onClose}>取消</Button>
          <Button type="primary" onClick={handleSave}>
            保存
          </Button>
        </Space>
      }
    >
      {saveError ? <Alert type="error" showIcon message={saveError.message} /> : null}
      {error ? <Alert type="error" showIcon message={error} style={{ marginTop: 12 }} /> : null}

      {draft ? (
        <Form layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item label="名称" required>
            <Input
              aria-label="凭据名称"
              value={draft.name}
              maxLength={100}
              placeholder="例如：公司后台、日常储蓄卡"
              onChange={(event) =>
                updateDraft((current) => ({ ...current, name: event.target.value }))
              }
            />
          </Form.Item>

          <Form.Item label="类型">
            <Select
              aria-label="凭据类型"
              value={draft.type}
              options={CREDENTIAL_TYPES.map((type) => ({
                value: type,
                label: CREDENTIAL_TYPE_LABELS[type]
              }))}
              onChange={(value) => handleTypeChange(value as CredentialType)}
            />
          </Form.Item>

          <Form.Item label="网址（可选）" extra="仅支持 HTTP/HTTPS；留空不会校验或拼接协议。">
            <Input
              aria-label="网址"
              value={draft.url}
              maxLength={2048}
              placeholder="https://example.com 或 内网地址"
              onChange={(event) =>
                updateDraft((current) => ({ ...current, url: event.target.value }))
              }
            />
          </Form.Item>

          <Form.Item label="图片">
            <CredentialImagePicker
              name={draft.name}
              image={currentImage}
              images={images}
              onChange={(asset) => {
                setImageAsset(asset)
                updateDraft((current) => ({ ...current, imageId: asset ? asset.id : null }))
              }}
            />
          </Form.Item>

          <Form.Item label="分类">
            <Select
              aria-label="分类"
              allowClear
              value={draft.categoryId ?? undefined}
              placeholder="未分类"
              options={categories.map((category: Category) => ({
                value: category.id,
                label: category.name
              }))}
              onChange={(value) =>
                updateDraft((current) => ({ ...current, categoryId: value ?? null }))
              }
            />
          </Form.Item>

          <Form.Item label="标签" extra="可输入新标签；每条凭据最多 20 个。">
            <Select
              aria-label="标签"
              mode="tags"
              value={tagNames}
              options={tags.map((tag) => ({ value: tag.name, label: tag.name }))}
              placeholder="选择或输入新标签，回车确认"
              tokenSeparators={[',']}
              onChange={(values) => handleTagNamesChange(values as string[])}
            />
          </Form.Item>

          <Form.Item label="备注">
            <Input.TextArea
              aria-label="备注"
              rows={3}
              maxLength={10000}
              value={draft.notes}
              onChange={(event) =>
                updateDraft((current) => ({ ...current, notes: event.target.value }))
              }
            />
          </Form.Item>

          <Space size="large">
            <Checkbox
              checked={draft.favorite}
              onChange={(event) =>
                updateDraft((current) => ({ ...current, favorite: event.target.checked }))
              }
            >
              收藏
            </Checkbox>
            <Checkbox
              checked={draft.pinned}
              onChange={(event) =>
                updateDraft((current) => ({ ...current, pinned: event.target.checked }))
              }
            >
              置顶
            </Checkbox>
          </Space>

          {typeFieldDefinitions.length > 0 ? (
            <div style={{ marginTop: 16 }}>
              {typeFieldDefinitions.map((field) => (
                <Form.Item key={field.key} label={field.label}>
                  <Input
                    aria-label={field.label}
                    value={draft.typeFields[field.key] ?? ''}
                    maxLength={field.key === 'cardNumber' ? 2048 : 256}
                    onChange={(event) => updateTypeField(field.key, event.target.value)}
                  />
                </Form.Item>
              ))}
            </div>
          ) : null}

          <Divider>账号项</Divider>

          {draft.items.length === 0 ? (
            <Typography.Paragraph type="secondary">
              暂无账号项。可以先保存凭据，之后再添加账号项。
            </Typography.Paragraph>
          ) : (
            <>
              <Form.Item label="默认账号项">
                <Select
                  aria-label="默认账号项"
                  value={defaultItemId}
                  options={[
                    { value: '', label: '不设默认项' },
                    ...draft.items.map((item, index) => ({
                      value: item.id,
                      label: getItemDisplayName(item, index)
                    }))
                  ]}
                  onChange={(value) =>
                    updateDraft((current) => ({
                      ...current,
                      items: current.items.map((item) => ({
                        ...item,
                        isDefault: item.id === value,
                        updatedAt: nowIso()
                      }))
                    }))
                  }
                />
              </Form.Item>

              <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                {draft.items.map((item, index) => {
                  const hidden = hiddenItemIds.has(item.id)
                  return (
                    <Card key={item.id} size="small">
                      <Form.Item label="账号项名称">
                        <Input
                          aria-label={`账号项 ${index + 1} 名称`}
                          value={item.name}
                          maxLength={64}
                          placeholder="例如：主号、备用号"
                          onChange={(event) => updateItem(item.id, { name: event.target.value })}
                        />
                      </Form.Item>

                      {draft.type !== 'bank-card' ? (
                        <Form.Item label="用户名 / 账号">
                          <Input
                            aria-label={`账号项 ${index + 1} 用户名`}
                            value={item.username}
                            maxLength={256}
                            onChange={(event) =>
                              updateItem(item.id, { username: event.target.value })
                            }
                          />
                        </Form.Item>
                      ) : null}

                      <Form.Item label={draft.type === 'bank-card' ? 'PIN' : '密码'}>
                        <Space.Compact style={{ width: '100%' }}>
                          <Input
                            aria-label={`账号项 ${index + 1} ${
                              draft.type === 'bank-card' ? 'PIN' : '密码'
                            }`}
                            type={hidden ? 'password' : 'text'}
                            autoComplete="off"
                            value={item.password}
                            maxLength={1024}
                            onChange={(event) =>
                              updateItem(item.id, { password: event.target.value })
                            }
                          />
                          <Button
                            type="text"
                            size="small"
                            onClick={() =>
                              setHiddenItemIds((current) => {
                                const next = new Set(current)
                                if (next.has(item.id)) next.delete(item.id)
                                else next.add(item.id)
                                return next
                              })
                            }
                          >
                            {hidden ? '显示' : '隐藏'}
                          </Button>
                        </Space.Compact>
                      </Form.Item>

                      <Form.Item label="账号项备注">
                        <Input.TextArea
                          aria-label={`账号项 ${index + 1} 备注`}
                          rows={2}
                          maxLength={5000}
                          value={item.notes}
                          onChange={(event) => updateItem(item.id, { notes: event.target.value })}
                        />
                      </Form.Item>

                      <Button danger type="text" onClick={() => setPendingRemoveItemId(item.id)}>
                        删除账号项
                      </Button>
                    </Card>
                  )
                })}
              </Space>
            </>
          )}

          <Button
            type="dashed"
            block
            style={{ marginTop: 12 }}
            disabled={draft.items.length >= 200}
            onClick={addItem}
          >
            添加账号项
          </Button>
        </Form>
      ) : null}

      <Modal
        open={pendingType !== null}
        title="切换凭据类型"
        okText="确认切换"
        cancelText="取消"
        onCancel={() => setPendingType(null)}
        onOk={() => {
          if (pendingType) applyType(pendingType)
          setPendingType(null)
        }}
      >
        {pendingType ? (
          <>
            <Typography.Paragraph>
              切换为“{CREDENTIAL_TYPE_LABELS[pendingType]}”将丢弃以下已填写字段：
            </Typography.Paragraph>
            <ul>
              {discardedFields.map((field) => (
                <li key={field.key}>{field.label}</li>
              ))}
            </ul>
            <Typography.Text type="secondary">
              取消后当前类型和字段保持不变；保存前已保存的记录不会被修改。
            </Typography.Text>
          </>
        ) : null}
      </Modal>

      <Modal
        open={pendingRemoveItemId !== null}
        title="删除账号项"
        okText="删除"
        cancelText="取消"
        okButtonProps={{ danger: true }}
        onCancel={() => setPendingRemoveItemId(null)}
        onOk={removeItem}
      >
        确定删除该账号项吗？凭据、图片和备注会保留。
      </Modal>
    </Drawer>
  )
}
