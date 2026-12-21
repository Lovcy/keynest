import {
  CopyOutlined,
  GlobalOutlined,
  LoginOutlined,
  MoreOutlined,
  PushpinFilled,
  PushpinOutlined,
  StarFilled,
  StarOutlined
} from '@ant-design/icons'
import { Button, Card, Dropdown, Modal, Space, Tag, Typography } from 'antd'
import type { MenuProps } from 'antd'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  canQuickLogin,
  getCopyFieldsForCard,
  getOpenableUrl,
  type CopyField
} from '@shared/credential-actions'
import {
  getCredentialSummary,
  getCredentialTypeLabel,
  getItemDisplayName,
  getMaskedCardNumber,
  resolveSelectedItem
} from '@shared/credentials'
import type { CopyKind } from '@shared/types/ipc'
import type { Credential, CredentialItem, ImageAsset } from '@shared/types/vault'
import { useCredentialActions } from '../../hooks/use-credential-actions'
import { useVaultStore } from '../../stores/vault-store'
import { CredentialAvatar } from './CredentialAvatar'

export interface CredentialCardProps {
  credential: Credential
  categoryName: string | null
  tagNames: string[]
  image: ImageAsset | null
  matchedItemName?: string | null
}

type PendingAction = { type: 'copy'; kind: CopyKind } | { type: 'quick-login' }

export function CredentialCard({
  credential,
  categoryName,
  tagNames,
  image,
  matchedItemName = null
}: CredentialCardProps) {
  const navigate = useNavigate()
  const toggleFavorite = useVaultStore((state) => state.toggleFavorite)
  const togglePinned = useVaultStore((state) => state.togglePinned)
  const actions = useCredentialActions()
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
  const cardNumber = credential.type === 'bank-card' ? (credential.typeFields.cardNumber ?? '') : ''

  const openableUrl = getOpenableUrl(credential)
  const selectedItem = resolveSelectedItem(credential.items, null)
  const selectedFields = getCopyFieldsForCard(credential, selectedItem)

  const availableFields = useMemo(() => {
    const byKind = new Map<CopyKind, CopyField>()
    for (const entry of credential.items) {
      for (const field of getCopyFieldsForCard(credential, entry)) {
        if (!byKind.has(field.kind)) byKind.set(field.kind, field)
      }
    }
    return [...byKind.values()]
  }, [credential])

  const quickLoginAvailable =
    openableUrl !== null && credential.items.some((entry) => entry.username !== '')

  const menuItems: MenuProps['items'] = [
    ...availableFields.map((field) => ({
      key: `copy:${field.kind}`,
      label: `复制${field.label}`,
      icon: <CopyOutlined />
    })),
    ...(quickLoginAvailable
      ? [{ key: 'quick-login', label: '快捷登录', icon: <LoginOutlined /> }]
      : [])
  ]

  const pendingCandidates = useMemo(() => {
    if (!pendingAction) return []
    if (pendingAction.type === 'quick-login') {
      return credential.items.filter((entry) => entry.username !== '')
    }
    return credential.items.filter((entry) =>
      getCopyFieldsForCard(credential, entry).some((field) => field.kind === pendingAction.kind)
    )
  }, [credential, pendingAction])

  const executeCopy = (item: CredentialItem, kind: CopyKind): void => {
    const field = getCopyFieldsForCard(credential, item).find((entry) => entry.kind === kind)
    if (field) void actions.copyField(credential.id, field)
  }

  const handleMenuClick: MenuProps['onClick'] = ({ key, domEvent }) => {
    domEvent.stopPropagation()
    if (key === 'quick-login') {
      if (openableUrl && selectedItem && canQuickLogin(credential, selectedItem)) {
        void actions.quickLogin(credential.id, openableUrl, selectedItem.username)
      } else {
        setPendingAction({ type: 'quick-login' })
      }
      return
    }

    if (!key.startsWith('copy:')) return
    const kind = key.slice('copy:'.length) as CopyKind
    if (selectedItem && selectedFields.some((field) => field.kind === kind)) {
      executeCopy(selectedItem, kind)
      return
    }
    setPendingAction({ type: 'copy', kind })
  }

  const handleSelectItem = (item: CredentialItem): void => {
    const action = pendingAction
    setPendingAction(null)
    if (!action) return

    if (action.type === 'quick-login') {
      if (openableUrl) void actions.quickLogin(credential.id, openableUrl, item.username)
      return
    }
    executeCopy(item, action.kind)
  }

  return (
    <>
      <Card
        className="credential-card"
        hoverable
        data-testid="credential-card"
        onClick={() => navigate(`/vault/credentials/${credential.id}`)}
      >
        <div className="credential-card-main">
          <CredentialAvatar name={credential.name} image={image} />
          <div className="credential-card-copy">
            <Space size={4} wrap>
              <Typography.Text strong ellipsis>
                {credential.name}
              </Typography.Text>
              <Tag color="blue">{getCredentialTypeLabel(credential.type)}</Tag>
              {categoryName ? <Tag>{categoryName}</Tag> : null}
              {tagNames.slice(0, 2).map((tagName) => (
                <Tag key={tagName}>{tagName}</Tag>
              ))}
              {tagNames.length > 2 ? <Tag>+{tagNames.length - 2}</Tag> : null}
            </Space>
            <Typography.Text type="secondary" ellipsis>
              {getCredentialSummary(credential)}
            </Typography.Text>
            {cardNumber ? (
              <Typography.Text type="secondary">{getMaskedCardNumber(cardNumber)}</Typography.Text>
            ) : null}
            <Typography.Text type="secondary">{credential.items.length} 个账号项</Typography.Text>
            {matchedItemName !== null ? (
              <Typography.Text type="secondary">
                {matchedItemName === '' ? '命中账号项' : `命中账号项：${matchedItemName}`}
              </Typography.Text>
            ) : null}
          </div>
        </div>
        <Space size={2} className="credential-card-actions">
          {openableUrl ? (
            <Button
              type="text"
              aria-label={`打开网站 ${credential.name}`}
              icon={<GlobalOutlined />}
              onClick={(event) => {
                event.stopPropagation()
                void actions.openUrl(credential.id, openableUrl)
              }}
            />
          ) : null}
          {menuItems.length > 0 ? (
            <Dropdown menu={{ items: menuItems, onClick: handleMenuClick }} trigger={['click']}>
              <Button
                type="text"
                aria-label={`更多操作 ${credential.name}`}
                icon={<MoreOutlined />}
                onClick={(event) => event.stopPropagation()}
              />
            </Dropdown>
          ) : null}
          <Button
            type="text"
            aria-label={`${credential.favorite ? '取消收藏' : '收藏'} ${credential.name}`}
            icon={credential.favorite ? <StarFilled /> : <StarOutlined />}
            onClick={(event) => {
              event.stopPropagation()
              toggleFavorite(credential.id)
            }}
          />
          <Button
            type="text"
            aria-label={`${credential.pinned ? '取消置顶' : '置顶'} ${credential.name}`}
            icon={credential.pinned ? <PushpinFilled /> : <PushpinOutlined />}
            onClick={(event) => {
              event.stopPropagation()
              togglePinned(credential.id)
            }}
          />
        </Space>
      </Card>

      <Modal
        open={pendingAction !== null}
        title={pendingAction?.type === 'quick-login' ? '选择账号项后快捷登录' : '选择账号项'}
        footer={null}
        onCancel={() => setPendingAction(null)}
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          {pendingCandidates.map((entry) => (
            <Button key={entry.id} block onClick={() => handleSelectItem(entry)}>
              {getItemDisplayName(entry, credential.items.indexOf(entry))}
            </Button>
          ))}
        </Space>
      </Modal>
    </>
  )
}
