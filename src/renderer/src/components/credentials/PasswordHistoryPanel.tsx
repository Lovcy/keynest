import { CopyOutlined, HistoryOutlined } from '@ant-design/icons'
import { App, Button, Modal } from 'antd'
import { useState } from 'react'
import type { CredentialItem, PasswordHistoryEntry } from '@shared/types/vault'
import { ACTION_MESSAGES, getCopySuccessMessage } from '../../lib/action-feedback'
import { useVaultStore } from '../../stores/vault-store'

/** 未展开时最多展示的条数。 */
const COLLAPSED_LIMIT = 5

export interface PasswordHistoryPanelProps {
  credentialId: string
  item: CredentialItem
  itemName: string
}

function workbenchApi() {
  if (typeof window === 'undefined' || !window.workbench) return null
  return window.workbench
}

/** 历史时间按本地时区展示，便于用户对照自己的修改时间。 */
export function formatHistoryTime(value: string): string {
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return value
  const date = new Date(time)
  const pad = (part: number): string => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`
}

/**
 * 账号项的密码历史：按时间倒序展示旧密码，支持复制与恢复。
 *
 * 仅密码字段有历史；银行卡 PIN 不记录，因此银行卡凭据不会渲染本面板。
 */
export function PasswordHistoryPanel({ credentialId, item, itemName }: PasswordHistoryPanelProps) {
  const { message } = App.useApp()
  const [modal, contextHolder] = Modal.useModal()
  const [expanded, setExpanded] = useState(false)
  const entries = item.passwordHistory

  if (entries.length === 0) return null

  const visible = expanded ? entries : entries.slice(0, COLLAPSED_LIMIT)

  const handleCopy = async (value: string): Promise<void> => {
    const api = workbenchApi()
    if (!api) return
    const result = await api.clipboard.copy({ value, kind: 'password' })
    if (!result.ok) {
      message.error(ACTION_MESSAGES.copyFailed)
      return
    }
    const clearSeconds = useVaultStore.getState().payload?.vault.settings.clipboardClearSeconds ?? 0
    message.success(getCopySuccessMessage('历史密码', clearSeconds))
  }

  const handleRestore = (entry: PasswordHistoryEntry): void => {
    modal.confirm({
      title: '恢复这条历史密码？',
      content: `「${itemName}」的当前密码会移入历史，并替换为这条历史密码。`,
      okText: '恢复',
      cancelText: '取消',
      onOk: () => {
        useVaultStore.getState().restoreItemPassword(credentialId, item.id, entry.id)
        message.success('已恢复历史密码')
      }
    })
  }

  return (
    <section className="password-history" aria-label={`${itemName} 的密码历史`}>
      {contextHolder}
      <header className="password-history-header">
        <HistoryOutlined />
        <span>历史密码（{entries.length}）</span>
      </header>

      <ul className="password-history-list">
        {visible.map((entry) => {
          const index = entries.indexOf(entry)
          return (
            <li key={entry.id} className="password-history-row">
              <span className="password-history-time">{formatHistoryTime(entry.changedAt)}</span>
              <span className="password-history-value">{entry.value}</span>
              <span className="password-history-actions">
                <Button
                  type="text"
                  size="small"
                  className="detail-inline-action"
                  aria-label={`复制历史密码 ${index + 1}`}
                  icon={<CopyOutlined />}
                  onClick={() => void handleCopy(entry.value)}
                >
                  复制
                </Button>
                <Button
                  type="text"
                  size="small"
                  className="detail-inline-action"
                  aria-label={`恢复历史密码 ${index + 1}`}
                  onClick={() => handleRestore(entry)}
                >
                  恢复
                </Button>
              </span>
            </li>
          )
        })}
      </ul>

      {entries.length > COLLAPSED_LIMIT ? (
        <Button
          type="text"
          className="password-history-toggle"
          onClick={() => setExpanded((current) => !current)}
        >
          {expanded ? '收起' : `展开全部（${entries.length}）`}
        </Button>
      ) : null}
    </section>
  )
}
