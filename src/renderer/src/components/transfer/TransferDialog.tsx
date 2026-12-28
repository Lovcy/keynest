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
        className="transfer-tabs"
        defaultActiveKey={initialTab}
        items={[
          {
            key: 'export',
            label: '导出',
            children: (
              <div className="transfer-pane">
                <ExportPanel />
              </div>
            )
          },
          {
            key: 'import',
            label: '导入',
            // 导入页自己分成「CSV 模板」与「导入流程」两个分块，不再套一层。
            children: <ImportPanel />
          }
        ]}
      />
    </Modal>
  )
}
