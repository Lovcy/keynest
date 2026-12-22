import {
  ClockCircleOutlined,
  CopyOutlined,
  GlobalOutlined,
  LoginOutlined,
  MoreOutlined,
  PushpinFilled,
  PushpinOutlined,
  StarFilled,
  StarOutlined,
  TeamOutlined
} from '@ant-design/icons'
import { Button, Card, Dropdown, Modal, Space, Tag, Tooltip } from 'antd'
import type { MenuProps } from 'antd'
import { useMemo, useState } from 'react'
import type { KeyboardEvent } from 'react'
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
import { formatRelativeTime } from '../../lib/format'
import { useVaultStore } from '../../stores/vault-store'
import { IconButton } from '../ui/IconButton'
import { CredentialAvatar } from './CredentialAvatar'

export interface CredentialCardProps {
  credential: Credential
  categoryName: string | null
  tagNames: string[]
  image: ImageAsset | null
  matchedItemName?: string | null
  layout?: 'grid' | 'list'
}

type PendingAction = { type: 'copy'; kind: CopyKind } | { type: 'quick-login' }

export function CredentialCard({
  credential,
  categoryName,
  tagNames,
  image,
  matchedItemName = null,
  layout = 'grid'
}: CredentialCardProps) {
  const navigate = useNavigate()
  const toggleFavorite = useVaultStore((state) => state.toggleFavorite)
  const togglePinned = useVaultStore((state) => state.togglePinned)
  const actions = useCredentialActions()
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
  const cardNumber = credential.type === 'bank-card' ? (credential.typeFields.cardNumber ?? '') : ''
  const maskedCardNumber = cardNumber === '' ? null : getMaskedCardNumber(cardNumber)
  const summary = getCredentialSummary(credential)
  const showCardNumber = maskedCardNumber !== null && maskedCardNumber !== summary
  const matchLabel =
    matchedItemName === null
      ? null
      : matchedItemName === ''
        ? '命中账号项'
        : `命中账号项：${matchedItemName}`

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
      : []),
    ...(availableFields.length > 0 || quickLoginAvailable ? [{ type: 'divider' as const }] : []),
    {
      key: 'toggle-pin',
      label: credential.pinned ? '取消置顶' : '置顶',
      icon: credential.pinned ? <PushpinFilled /> : <PushpinOutlined />
    }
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

  const openDetail = (): void => {
    navigate(`/vault/credentials/${credential.id}`)
  }

  const handleCardKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.target !== event.currentTarget) return
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    openDetail()
  }

  const handleMenuClick: MenuProps['onClick'] = ({ key, domEvent }) => {
    domEvent.stopPropagation()
    if (key === 'toggle-pin') {
      togglePinned(credential.id)
      return
    }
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
        className={`credential-card${layout === 'list' ? ' is-list' : ''}`}
        hoverable
        tabIndex={0}
        aria-label={`查看凭据 ${credential.name}`}
        data-testid="credential-card"
        onClick={openDetail}
        onKeyDown={handleCardKeyDown}
      >
        <div className="credential-card-head">
          <CredentialAvatar
            name={credential.name}
            image={image}
            size={layout === 'list' ? 40 : 44}
          />
          <div className="credential-card-heading">
            <Tooltip title={credential.name} placement="top" mouseEnterDelay={0.3}>
              <span className="credential-card-title">{credential.name}</span>
            </Tooltip>
          </div>
          <Space
            size={4}
            className="credential-card-actions"
            onClick={(event) => event.stopPropagation()}
          >
            {openableUrl ? (
              <IconButton
                tooltip="打开网站"
                label={`打开网站 ${credential.name}`}
                icon={<GlobalOutlined />}
                onClick={() => void actions.openUrl(credential.id, openableUrl)}
              />
            ) : null}
            <IconButton
              tooltip={credential.favorite ? '取消收藏' : '收藏'}
              label={`${credential.favorite ? '取消收藏' : '收藏'} ${credential.name}`}
              icon={credential.favorite ? <StarFilled /> : <StarOutlined />}
              active={credential.favorite}
              onClick={() => toggleFavorite(credential.id)}
            />
            {menuItems.length > 0 ? (
              <Dropdown menu={{ items: menuItems, onClick: handleMenuClick }} trigger={['click']}>
                <IconButton
                  tooltip="更多操作"
                  label={`更多操作 ${credential.name}`}
                  icon={<MoreOutlined />}
                />
              </Dropdown>
            ) : null}
          </Space>
        </div>

        <div className="credential-card-content">
          <div className="credential-card-tags">
            <Tag bordered={false} className="credential-chip is-type">
              {getCredentialTypeLabel(credential.type)}
            </Tag>
            {categoryName ? (
              <Tag bordered={false} className="credential-chip">
                {categoryName}
              </Tag>
            ) : null}
            {tagNames.slice(0, 2).map((tagName) => (
              <Tag key={tagName} bordered={false} className="credential-chip">
                {tagName}
              </Tag>
            ))}
            {tagNames.length > 2 ? (
              <Tag bordered={false} className="credential-chip is-more">
                +{tagNames.length - 2}
              </Tag>
            ) : null}
            {matchLabel ? (
              <Tag bordered={false} className="credential-chip is-match" title={matchLabel}>
                {matchLabel}
              </Tag>
            ) : null}
          </div>
          <div className="credential-card-summary" title={summary}>
            {credential.url !== '' ? <GlobalOutlined aria-hidden /> : null}
            <span className="credential-card-summary-text">{summary}</span>
            {showCardNumber ? (
              <span className="credential-card-card-number">{maskedCardNumber}</span>
            ) : null}
          </div>
        </div>

        <div className="credential-card-footer">
          <span className="credential-card-meta">
            <TeamOutlined aria-hidden /> {credential.items.length} 个账号项
          </span>
          <span className="credential-card-meta">
            <ClockCircleOutlined aria-hidden /> {formatRelativeTime(credential.lastUsedAt)}
          </span>
        </div>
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
