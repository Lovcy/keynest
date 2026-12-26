import { Modal, Tabs } from 'antd'
import { ExportPanel } from './ExportPanel'
import { ImportPanel } from './ImportPanel'

interface TransferDialogProps {
  open: boolean
  onClose: () => void
  initialTab?: 'export' | 'import'
}

export function TransferDialog({ open, onClose, initialTab = 'export' }: TransferDialogProps) {
  return (
    <Modal
      open={open}
      title="导入导出"
      footer={null}
      width={720}
      destroyOnHidden
      onCancel={onClose}
    >
      <Tabs
        defaultActiveKey={initialTab}
        items={[
          { key: 'export', label: '导出', children: <ExportPanel /> },
          { key: 'import', label: '导入', children: <ImportPanel /> }
        ]}
      />
    </Modal>
  )
}
