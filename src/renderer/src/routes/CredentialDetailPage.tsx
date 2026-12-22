import {
  ArrowLeftOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  GlobalOutlined,
  LoginOutlined,
  PushpinFilled,
  PushpinOutlined,
  StarFilled,
  StarOutlined
} from '@ant-design/icons'
import { Alert, Button, Card, Divider, Empty, Select, Space, Tag, Typography } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { canQuickLogin, getCopyFields, getOpenableUrl } from '@shared/credential-actions'
import {
  CREDENTIAL_TYPE_FIELDS,
  getCredentialSummary,
  getCredentialTypeLabel,
  getItemDisplayName,
  resolveSelectedItem
} from '@shared/credentials'
import { CredentialAvatar } from '../components/credentials/CredentialAvatar'
import { CredentialFormDrawer } from '../components/credentials/CredentialFormDrawer'
import { DeleteCredentialModal } from '../components/credentials/DeleteCredentialModal'
import { IconButton } from '../components/ui/IconButton'
import { useCredentialActions } from '../hooks/use-credential-actions'
import { useSessionStore } from '../stores/session-store'
import { useVaultStore } from '../stores/vault-store'

export function CredentialDetailPage() {
  const navigate = useNavigate()
  const { credentialId } = useParams<{ credentialId: string }>()
  const status = useSessionStore((state) => state.status)
  const payload = useVaultStore((state) => state.payload)
  const saveError = useVaultStore((state) => state.saveError)
  const deleteCredential = useVaultStore((state) => state.deleteCredential)
  const toggleFavorite = useVaultStore((state) => state.toggleFavorite)
  const togglePinned = useVaultStore((state) => state.togglePinned)
  const actions = useCredentialActions()

  const credential = payload?.credentials.find((entry) => entry.id === credentialId) ?? null
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null)
  const [hiddenItemId, setHiddenItemId] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const markedCredentialIdRef = useRef<string | null>(null)
  const currentCredentialId = credential?.id ?? null

  useEffect(() => {
    if (status === 'welcome') navigate('/welcome', { replace: true })
    else if (status === 'locked') navigate('/locked', { replace: true })
  }, [status, navigate])

  useEffect(() => {
    if (status !== 'unlocked' || !currentCredentialId) return
    if (markedCredentialIdRef.current === currentCredentialId) return
    markedCredentialIdRef.current = currentCredentialId
    useVaultStore.getState().markCredentialUsed(currentCredentialId)
  }, [currentCredentialId, status])

  useEffect(() => {
    setSelectedItemId(null)
    setHiddenItemId(null)
  }, [credential?.id])

  if (!credential) {
    return (
      <main className="home-shell">
        <Empty description="凭据不存在或已被删除">
          <Button onClick={() => navigate('/vault')}>返回工作台</Button>
        </Empty>
      </main>
    )
  }

  const category = credential.categoryId
    ? payload?.categories.find((entry) => entry.id === credential.categoryId)
    : null
  const tags = payload?.tags.filter((tag) => credential.tagIds.includes(tag.id)) ?? []
  const image = credential.imageId ? (payload?.images[credential.imageId] ?? null) : null
  const currentItem = resolveSelectedItem(credential.items, selectedItemId)
  const passwordLabel = credential.type === 'bank-card' ? 'PIN' : '密码'
  const passwordHidden = currentItem ? hiddenItemId === currentItem.id : false
  const needsSelection = credential.items.length > 1 && currentItem === null
  const openableUrl = getOpenableUrl(credential)
  const copyFields = getCopyFields(credential, currentItem)
  const usernameField = copyFields.find((field) => field.kind === 'username') ?? null
  const passwordField =
    copyFields.find((field) => field.kind === 'password' || field.kind === 'pin') ?? null
  const cardNumberField = copyFields.find((field) => field.kind === 'card-number') ?? null
  const quickLoginItem = canQuickLogin(credential, currentItem) ? currentItem : null

  return (
    <main className="home-shell">
      <Space direction="vertical" size="large" style={{ width: '100%' }}>
        <header className="home-header">
          <Space align="start">
            <IconButton
              tooltip="返回工作台"
              icon={<ArrowLeftOutlined />}
              onClick={() => navigate('/vault')}
            />
            <CredentialAvatar name={credential.name} image={image} size={56} />
            <div>
              <Typography.Title level={2} style={{ marginTop: 0, marginBottom: 4 }}>
                {credential.name}
              </Typography.Title>
              <Space wrap>
                <Tag color="blue">{getCredentialTypeLabel(credential.type)}</Tag>
                {category ? <Tag>{category.name}</Tag> : null}
                {tags.map((tag) => (
                  <Tag key={tag.id}>{tag.name}</Tag>
                ))}
                {credential.favorite ? <Tag color="gold">已收藏</Tag> : null}
                {credential.pinned ? <Tag color="purple">已置顶</Tag> : null}
              </Space>
            </div>
          </Space>
          <Space wrap>
            {openableUrl ? (
              <Button
                icon={<GlobalOutlined />}
                onClick={() => void actions.openUrl(credential.id, openableUrl)}
              >
                打开网站
              </Button>
            ) : null}
            {openableUrl && quickLoginItem ? (
              <Button
                type="primary"
                ghost
                icon={<LoginOutlined />}
                onClick={() =>
                  void actions.quickLogin(credential.id, openableUrl, quickLoginItem.username)
                }
              >
                快捷登录
              </Button>
            ) : null}
            <IconButton
              tooltip={credential.favorite ? '取消收藏' : '收藏'}
              label={credential.favorite ? '取消收藏' : '收藏凭据'}
              icon={credential.favorite ? <StarFilled /> : <StarOutlined />}
              active={credential.favorite}
              onClick={() => toggleFavorite(credential.id)}
            />
            <IconButton
              tooltip={credential.pinned ? '取消置顶' : '置顶'}
              label={credential.pinned ? '取消置顶' : '置顶凭据'}
              icon={credential.pinned ? <PushpinFilled /> : <PushpinOutlined />}
              active={credential.pinned}
              onClick={() => togglePinned(credential.id)}
            />
            <Button icon={<EditOutlined />} onClick={() => setFormOpen(true)}>
              编辑凭据
            </Button>
            <Button danger icon={<DeleteOutlined />} onClick={() => setDeleteOpen(true)}>
              删除凭据
            </Button>
          </Space>
        </header>

        {saveError ? <Alert type="error" showIcon message={saveError.message} /> : null}

        <Card title="凭据信息">
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Typography.Text type="secondary">{getCredentialSummary(credential)}</Typography.Text>
            {credential.url ? (
              <Typography.Text style={{ wordBreak: 'break-all' }}>
                网址：{credential.url}
              </Typography.Text>
            ) : null}

            {CREDENTIAL_TYPE_FIELDS[credential.type].map((field) => {
              const value = credential.typeFields[field.key] ?? ''
              return (
                <Space key={field.key} align="center" wrap>
                  <Typography.Text>
                    {field.label}：{value === '' ? '未设置' : value}
                  </Typography.Text>
                  {field.key === 'cardNumber' && cardNumberField ? (
                    <Button
                      type="link"
                      size="small"
                      aria-label="复制卡号"
                      icon={<CopyOutlined />}
                      onClick={() => void actions.copyField(credential.id, cardNumberField)}
                    >
                      复制卡号
                    </Button>
                  ) : null}
                </Space>
              )
            })}

            {credential.notes ? (
              <div>
                <Typography.Text strong>备注</Typography.Text>
                <Typography.Paragraph style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>
                  {credential.notes}
                </Typography.Paragraph>
              </div>
            ) : null}
          </Space>
        </Card>

        <Card
          title="账号项"
          extra={
            <Button type="link" onClick={() => setFormOpen(true)}>
              添加账号项
            </Button>
          }
        >
          {credential.items.length === 0 ? (
            <Empty description="暂无账号项">
              <Button onClick={() => setFormOpen(true)}>编辑凭据并添加账号项</Button>
            </Empty>
          ) : (
            <Space direction="vertical" size="middle" style={{ width: '100%' }}>
              {credential.items.length > 1 ? (
                <Select
                  aria-label="选择账号项"
                  style={{ minWidth: 240 }}
                  placeholder="请选择账号项"
                  value={currentItem?.id}
                  options={credential.items.map((item, index) => ({
                    value: item.id,
                    label: getItemDisplayName(item, index)
                  }))}
                  onChange={(value) => {
                    setSelectedItemId(value)
                    setHiddenItemId(null)
                  }}
                />
              ) : null}

              {needsSelection ? (
                <Alert type="info" showIcon message="请选择账号项后查看密码或 PIN" />
              ) : null}

              {currentItem ? (
                <>
                  <Divider style={{ margin: '4px 0' }} />
                  <Typography.Text strong>
                    {getItemDisplayName(currentItem, credential.items.indexOf(currentItem))}
                  </Typography.Text>
                  {credential.type !== 'bank-card' ? (
                    <Space align="center" wrap>
                      <Typography.Text>
                        用户名 / 账号：
                        {currentItem.username === '' ? '未设置' : currentItem.username}
                      </Typography.Text>
                      {usernameField ? (
                        <Button
                          type="link"
                          size="small"
                          aria-label={`复制${usernameField.label}`}
                          icon={<CopyOutlined />}
                          onClick={() => void actions.copyField(credential.id, usernameField)}
                        >
                          复制{usernameField.label}
                        </Button>
                      ) : null}
                    </Space>
                  ) : null}
                  <Space align="center">
                    <Typography.Text>
                      {passwordLabel}：
                      {currentItem.password === '' ? (
                        '未设置'
                      ) : (
                        <Typography.Text code>
                          {passwordHidden ? '••••••••' : currentItem.password}
                        </Typography.Text>
                      )}
                    </Typography.Text>
                    {currentItem.password !== '' ? (
                      <Button
                        type="link"
                        aria-label={`${passwordHidden ? '显示' : '隐藏'}${passwordLabel}`}
                        onClick={() => setHiddenItemId(passwordHidden ? null : currentItem.id)}
                      >
                        {passwordHidden ? '显示' : '隐藏'}
                      </Button>
                    ) : null}
                    {passwordField ? (
                      <Button
                        type="link"
                        size="small"
                        aria-label={`复制${passwordField.label}`}
                        icon={<CopyOutlined />}
                        onClick={() => void actions.copyField(credential.id, passwordField)}
                      >
                        复制{passwordField.label}
                      </Button>
                    ) : null}
                  </Space>
                  {currentItem.notes ? (
                    <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', marginBottom: 0 }}>
                      备注：{currentItem.notes}
                    </Typography.Paragraph>
                  ) : null}
                </>
              ) : null}
            </Space>
          )}
        </Card>
      </Space>

      <CredentialFormDrawer
        open={formOpen}
        initial={credential}
        onClose={() => setFormOpen(false)}
      />
      <DeleteCredentialModal
        credential={credential}
        open={deleteOpen}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => {
          deleteCredential(credential.id)
          setDeleteOpen(false)
          navigate('/vault')
        }}
      />
    </main>
  )
}
