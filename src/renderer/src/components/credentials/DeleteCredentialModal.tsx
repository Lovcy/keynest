import { Modal, Typography } from 'antd'
import type { Credential } from '@shared/types/vault'

export interface DeleteCredentialModalProps {
  credential: Credential | null
  open: boolean
  onCancel: () => void
  onConfirm: () => void
}

export function DeleteCredentialModal({
  credential,
  open,
  onCancel,
  onConfirm
}: DeleteCredentialModalProps) {
  return (
    <Modal
      open={open}
      title="删除凭据"
      okText="删除"
      cancelText="取消"
      okButtonProps={{ danger: true }}
      onCancel={onCancel}
      onOk={onConfirm}
      destroyOnHidden
    >
      {credential ? (
        <Typography.Paragraph>
          确定删除“{credential.name}”吗？将同时移入回收站 {credential.items.length}{' '}
          个账号项，可在回收站中恢复。
        </Typography.Paragraph>
      ) : null}
    </Modal>
  )
}
