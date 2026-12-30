import {
  ArrowLeftOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  GlobalOutlined,
  PlusOutlined
} from '@ant-design/icons'
import { Alert, App, Button, Empty, Space, Tag, Typography } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { getCopyFields, getOpenableUrl } from '@shared/credential-actions'
import {
  CREDENTIAL_TYPE_FIELDS,
  getCredentialTypeLabel,
  getItemDisplayName
} from '@shared/credentials'
import { CredentialFormDrawer } from '../components/credentials/CredentialFormDrawer'
import { DeleteCredentialModal } from '../components/credentials/DeleteCredentialModal'
import { PasswordHistoryPanel } from '../components/credentials/PasswordHistoryPanel'
import { IconButton } from '../components/ui/IconButton'
import { useCredentialActions } from '../hooks/use-credential-actions'
import { formatRelativeTime } from '../lib/format'
import { useSessionStore } from '../stores/session-store'
import { useVaultStore } from '../stores/vault-store'

export function CredentialDetailPage() {
  const navigate = useNavigate()
  const { credentialId } = useParams<{ credentialId: string }>()
  const status = useSessionStore((state) => state.status)
  const payload = useVaultStore((state) => state.payload)
  const saveError = useVaultStore((state) => state.saveError)
  const deleteCredential = useVaultStore((state) => state.deleteCredential)
  const { message } = App.useApp()
  const actions = useCredentialActions()

  const credential = payload?.credentials.find((entry) => entry.id === credentialId) ?? null
  const [hiddenItemIds, setHiddenItemIds] = useState<Set<string>>(() => new Set())
  const [formOpen, setFormOpen] = useState(false)
  const [addItemToken, setAddItemToken] = useState<string | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const markedCredentialIdRef = useRef<string | null>(null)
  const currentCredentialId = credential?.id ?? null

  /** 打开编辑抽屉：只编辑现有内容，不改动账号项。 */
  const openForm = (): void => {
    setAddItemToken(null)
    setFormOpen(true)
  }

  /** 打开编辑抽屉并追加一个空白账号项：供「添加账号项」入口使用。 */
  const openFormWithNewItem = (): void => {
    setAddItemToken(crypto.randomUUID())
    setFormOpen(true)
  }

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

  const passwordLabel = credential.type === 'bank-card' ? 'PIN' : '密码'
  const openableUrl = getOpenableUrl(credential)
  const cardNumberField =
    getCopyFields(credential, null).find((field) => field.kind === 'card-number') ?? null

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
      {saveError ? (
        <Alert
          className="credential-detail-alert"
          type="error"
          showIcon
          message={saveError.message}
        />
      ) : null}

      <article className="credential-dossier">
        <header className="credential-detail-header">
          <div className="credential-detail-heading">
            <IconButton
              tooltip="返回工作台"
              icon={<ArrowLeftOutlined />}
              onClick={() => navigate('/vault')}
            />
            <div className="credential-detail-title-group">
              <Typography.Title level={1} className="credential-detail-title">
                {credential.name}
              </Typography.Title>
              <div className="credential-detail-meta">
                <Tag bordered={false} className="credential-detail-type">
                  {getCredentialTypeLabel(credential.type)}
                </Tag>
                <span className="credential-detail-updated">
                  更新于 {formatRelativeTime(credential.updatedAt)}
                </span>
              </div>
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
            <Button icon={<EditOutlined />} onClick={openForm}>
              编辑凭据
            </Button>
            <Button
              type="text"
              danger
              className="credential-detail-delete"
              icon={<DeleteOutlined />}
              onClick={() => setDeleteOpen(true)}
            >
              删除凭据
            </Button>
          </Space>
        </header>

        <div className="credential-detail-body">
          <section className="detail-section" aria-labelledby="credential-basic-title">
            <div className="detail-section-header">
              <Typography.Title
                level={2}
                id="credential-basic-title"
                className="detail-section-title"
              >
                基本信息
              </Typography.Title>
            </div>

            <dl className="detail-facts">
              {credential.url ? (
                <div className="detail-fact is-wide">
                  <dt>网址</dt>
                  <dd className="detail-url">{credential.url}</dd>
                </div>
              ) : null}

              {CREDENTIAL_TYPE_FIELDS[credential.type].map((field) => {
                const value = credential.typeFields[field.key] ?? ''
                return (
                  <div key={field.key} className="detail-fact">
                    <dt>{field.label}</dt>
                    <dd>
                      <span className={value === '' ? 'detail-value is-empty' : 'detail-value'}>
                        {value === '' ? '未设置' : value}
                      </span>
                      {field.key === 'cardNumber' && cardNumberField ? (
                        <Button
                          type="text"
                          size="small"
                          className="detail-inline-action"
                          aria-label="复制卡号"
                          icon={<CopyOutlined />}
                          onClick={() => void actions.copyField(credential.id, cardNumberField)}
                        >
                          复制卡号
                        </Button>
                      ) : null}
                    </dd>
                  </div>
                )
              })}

              {credential.notes ? (
                <div className="detail-fact is-wide">
                  <dt>备注</dt>
                  <dd className="detail-notes-body">{credential.notes}</dd>
                </div>
              ) : null}
            </dl>
          </section>

          <section className="detail-section" aria-labelledby="credential-accounts-title">
            <div className="detail-section-header">
              <div className="detail-section-heading">
                <Typography.Title
                  level={2}
                  id="credential-accounts-title"
                  className="detail-section-title"
                >
                  账号项
                </Typography.Title>
                {credential.items.length > 0 ? (
                  <span className="detail-section-count">{credential.items.length} 项</span>
                ) : null}
              </div>
              <Button
                type="text"
                className="detail-section-action"
                icon={<PlusOutlined />}
                onClick={openFormWithNewItem}
              >
                添加账号项
              </Button>
            </div>

            {credential.items.length === 0 ? (
              <Empty description="暂无账号项">
                <Button onClick={openForm}>编辑凭据并添加账号项</Button>
              </Empty>
            ) : (
              <div className="credential-account-list">
                {credential.items.map((item, index) => {
                  const itemName = getItemDisplayName(item, index)
                  const itemFields = getCopyFields(credential, item)
                  const usernameField =
                    itemFields.find((field) => field.kind === 'username') ?? null
                  const passwordField =
                    itemFields.find((field) => field.kind === 'password' || field.kind === 'pin') ??
                    null
                  const passwordHidden = hiddenItemIds.has(item.id)
                  const isDefault = credential.items.length > 1 && item.isDefault

                  return (
                    <section
                      key={item.id}
                      className={`credential-account-item${isDefault ? ' is-default' : ''}`}
                      aria-label={`账号项 ${itemName}`}
                    >
                      <header className="credential-account-item-header">
                        <span className="credential-account-name">{itemName}</span>
                        {isDefault ? (
                          <Tag bordered={false} className="credential-account-default">
                            默认
                          </Tag>
                        ) : null}
                      </header>

                      <dl className="account-facts">
                        {credential.type !== 'bank-card' ? (
                          <div className="account-fact">
                            <dt>用户名 / 账号</dt>
                            <dd>
                              <span
                                className={
                                  item.username === '' ? 'detail-value is-empty' : 'detail-value'
                                }
                              >
                                {item.username === '' ? '未设置' : item.username}
                              </span>
                              {usernameField ? (
                                <Button
                                  type="text"
                                  size="small"
                                  className="detail-inline-action"
                                  aria-label={`复制${usernameField.label} ${itemName}`}
                                  icon={<CopyOutlined />}
                                  onClick={() =>
                                    void actions.copyField(credential.id, usernameField)
                                  }
                                >
                                  复制{usernameField.label}
                                </Button>
                              ) : null}
                            </dd>
                          </div>
                        ) : null}

                        <div className="account-fact">
                          <dt>{passwordLabel}</dt>
                          <dd>
                            {item.password === '' ? (
                              <span className="detail-value is-empty">未设置</span>
                            ) : (
                              <span className="detail-secret">
                                {passwordHidden ? '••••••••' : item.password}
                              </span>
                            )}
                            {item.password !== '' ? (
                              <Button
                                type="text"
                                size="small"
                                className="detail-inline-action"
                                aria-label={`${passwordHidden ? '显示' : '隐藏'}${passwordLabel} ${itemName}`}
                                onClick={() => toggleItemHidden(item.id)}
                              >
                                {passwordHidden ? '显示' : '隐藏'}
                              </Button>
                            ) : null}
                            {passwordField ? (
                              <Button
                                type="text"
                                size="small"
                                className="detail-inline-action"
                                aria-label={`复制${passwordField.label} ${itemName}`}
                                icon={<CopyOutlined />}
                                onClick={() => void actions.copyField(credential.id, passwordField)}
                              >
                                复制{passwordField.label}
                              </Button>
                            ) : null}
                          </dd>
                        </div>

                        {item.notes ? (
                          <div className="account-fact is-wide">
                            <dt>备注</dt>
                            <dd className="detail-notes-body">{item.notes}</dd>
                          </div>
                        ) : null}
                      </dl>

                      <PasswordHistoryPanel
                        credentialId={credential.id}
                        item={item}
                        itemName={itemName}
                      />
                    </section>
                  )
                })}
              </div>
            )}
          </section>
        </div>
      </article>

      <CredentialFormDrawer
        open={formOpen}
        initial={credential}
        addItemToken={addItemToken}
        onClose={() => setFormOpen(false)}
      />
      <DeleteCredentialModal
        credential={credential}
        open={deleteOpen}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => {
          if (deleteCredential(credential.id)) {
            setDeleteOpen(false)
            navigate('/vault')
            return
          }
          setDeleteOpen(false)
          message.error('回收站已满，请先清理回收站再删除')
        }}
      />
    </main>
  )
}
