import {
  ArrowLeftOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  GlobalOutlined,
  LoginOutlined
} from '@ant-design/icons'
import { Alert, Button, Card, Empty, Space, Tag, Typography } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { canQuickLogin, getCopyFields, getOpenableUrl } from '@shared/credential-actions'
import {
  CREDENTIAL_TYPE_FIELDS,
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
  const actions = useCredentialActions()

  const credential = payload?.credentials.find((entry) => entry.id === credentialId) ?? null
  const [hiddenItemIds, setHiddenItemIds] = useState<Set<string>>(() => new Set())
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
    setHiddenItemIds(new Set())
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

  const image = credential.imageId ? (payload?.images[credential.imageId] ?? null) : null
  const defaultItem = resolveSelectedItem(credential.items, null)
  const passwordLabel = credential.type === 'bank-card' ? 'PIN' : '密码'
  const openableUrl = getOpenableUrl(credential)
  const cardNumberField =
    getCopyFields(credential, null).find((field) => field.kind === 'card-number') ?? null
  const quickLoginItem = canQuickLogin(credential, defaultItem) ? defaultItem : null

  const toggleItemHidden = (itemId: string): void => {
    setHiddenItemIds((current) => {
      const next = new Set(current)
      if (next.has(itemId)) next.delete(itemId)
      else next.add(itemId)
      return next
    })
  }

  return (
    <main className="home-shell">
      <Space direction="vertical" size="large" style={{ width: '100%' }}>
        <header className="credential-detail-header">
          <div className="credential-detail-heading">
            <IconButton
              tooltip="返回工作台"
              icon={<ArrowLeftOutlined />}
              onClick={() => navigate('/vault')}
            />
            <CredentialAvatar name={credential.name} image={image} size={56} />
            <div className="credential-detail-title-group">
              <Typography.Title level={2} className="credential-detail-title">
                {credential.name}
              </Typography.Title>
              <Tag bordered={false} className="credential-detail-type">
                {getCredentialTypeLabel(credential.type)}
              </Tag>
            </div>
          </div>
          <Space wrap align="center" className="credential-detail-actions">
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
                icon={<LoginOutlined />}
                onClick={() =>
                  void actions.quickLogin(credential.id, openableUrl, quickLoginItem.username)
                }
              >
                快捷登录
              </Button>
            ) : null}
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
          <div className="detail-info-grid">
            {credential.url ? (
              <Typography.Text className="detail-url">网址：{credential.url}</Typography.Text>
            ) : null}

            {CREDENTIAL_TYPE_FIELDS[credential.type].map((field) => {
              const value = credential.typeFields[field.key] ?? ''
              return (
                <div key={field.key} className="detail-field">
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
                </div>
              )
            })}

            {credential.notes ? (
              <div className="detail-notes">
                <span className="detail-notes-title">备注</span>
                <Typography.Paragraph className="detail-notes-body">
                  {credential.notes}
                </Typography.Paragraph>
              </div>
            ) : null}
          </div>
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
            <Space direction="vertical" size="middle" className="credential-account-list">
              {credential.items.map((item, index) => {
                const itemName = getItemDisplayName(item, index)
                const itemFields = getCopyFields(credential, item)
                const usernameField = itemFields.find((field) => field.kind === 'username') ?? null
                const passwordField =
                  itemFields.find((field) => field.kind === 'password' || field.kind === 'pin') ??
                  null
                const passwordHidden = hiddenItemIds.has(item.id)

                return (
                  <section
                    key={item.id}
                    className="credential-account-item"
                    aria-label={`账号项 ${itemName}`}
                  >
                    <div className="credential-account-item-header">
                      <Typography.Text strong>{itemName}</Typography.Text>
                      {credential.items.length > 1 && item.isDefault ? (
                        <Tag bordered={false} className="credential-account-default">
                          默认
                        </Tag>
                      ) : null}
                    </div>

                    {credential.type !== 'bank-card' ? (
                      <Space align="center" wrap>
                        <Typography.Text>
                          用户名 / 账号：{item.username === '' ? '未设置' : item.username}
                        </Typography.Text>
                        {usernameField ? (
                          <Button
                            type="link"
                            size="small"
                            aria-label={`复制${usernameField.label} ${itemName}`}
                            icon={<CopyOutlined />}
                            onClick={() => void actions.copyField(credential.id, usernameField)}
                          >
                            复制{usernameField.label}
                          </Button>
                        ) : null}
                      </Space>
                    ) : null}

                    <Space align="center" wrap>
                      <Typography.Text>
                        {passwordLabel}：
                        {item.password === '' ? (
                          '未设置'
                        ) : (
                          <Typography.Text code className="detail-secret">
                            {passwordHidden ? '••••••••' : item.password}
                          </Typography.Text>
                        )}
                      </Typography.Text>
                      {item.password !== '' ? (
                        <Button
                          type="link"
                          aria-label={`${passwordHidden ? '显示' : '隐藏'}${passwordLabel} ${itemName}`}
                          onClick={() => toggleItemHidden(item.id)}
                        >
                          {passwordHidden ? '显示' : '隐藏'}
                        </Button>
                      ) : null}
                      {passwordField ? (
                        <Button
                          type="link"
                          size="small"
                          aria-label={`复制${passwordField.label} ${itemName}`}
                          icon={<CopyOutlined />}
                          onClick={() => void actions.copyField(credential.id, passwordField)}
                        >
                          复制{passwordField.label}
                        </Button>
                      ) : null}
                    </Space>

                    {item.notes ? (
                      <Typography.Paragraph className="detail-notes-body">
                        备注：{item.notes}
                      </Typography.Paragraph>
                    ) : null}
                  </section>
                )
              })}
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
