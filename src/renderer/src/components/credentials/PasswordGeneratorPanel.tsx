import { Alert, App, Button, Checkbox, Input, InputNumber, Modal, Space, Typography } from 'antd'
import { useCallback, useEffect, useState } from 'react'
import {
  DEFAULT_PASSWORD_GENERATOR_OPTIONS,
  PASSWORD_GENERATOR_MAX_LENGTH,
  PASSWORD_GENERATOR_MIN_LENGTH,
  type PasswordGeneratorOptions
} from '@shared/password-generator'
import { ACTION_MESSAGES, getCopySuccessMessage } from '../../lib/action-feedback'
import { useVaultStore } from '../../stores/vault-store'

export interface PasswordGeneratorPanelProps {
  open: boolean
  onClose: () => void
  /** 把生成结果填入表单草稿；不触发保存。 */
  onApply: (value: string) => void
}

const CHARSET_TOGGLES: ReadonlyArray<{ key: CharsetToggleKey; label: string }> = [
  { key: 'lowercase', label: '小写字母' },
  { key: 'uppercase', label: '大写字母' },
  { key: 'digits', label: '数字' },
  { key: 'symbols', label: '符号' }
]

type CharsetToggleKey = 'lowercase' | 'uppercase' | 'digits' | 'symbols'

function workbenchApi() {
  if (typeof window === 'undefined' || !window.workbench) return null
  return window.workbench
}

export function PasswordGeneratorPanel({ open, onClose, onApply }: PasswordGeneratorPanelProps) {
  const { message } = App.useApp()
  const [options, setOptions] = useState<PasswordGeneratorOptions>(
    DEFAULT_PASSWORD_GENERATOR_OPTIONS
  )
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)

  const generate = useCallback(async (next: PasswordGeneratorOptions): Promise<void> => {
    const api = workbenchApi()
    if (!api) return
    setGenerating(true)
    const result = await api.password.generate(next)
    setGenerating(false)
    if (!result.ok) {
      setValue('')
      setError(result.error.message)
      return
    }
    setError(null)
    setValue(result.data.value)
  }, [])

  // 面板关闭时清空生成结果，不在内存中保留明文。
  useEffect(() => {
    if (!open) setValue('')
  }, [open])

  useEffect(() => {
    if (open) void generate(options)
  }, [open, options, generate])

  // 会话锁定时立即清空结果并关闭面板。
  useEffect(() => {
    const api = workbenchApi()
    if (!api || !open) return
    return api.events.onLocked(() => {
      setValue('')
      onClose()
    })
  }, [open, onClose])

  const canUse = value !== '' && error === null

  const handleCopy = async (): Promise<void> => {
    const api = workbenchApi()
    if (!api || value === '') return
    const result = await api.clipboard.copy({ value, kind: 'password' })
    if (!result.ok) {
      message.error(ACTION_MESSAGES.copyFailed)
      return
    }
    const clearSeconds = useVaultStore.getState().payload?.vault.settings.clipboardClearSeconds ?? 0
    message.success(getCopySuccessMessage('密码', clearSeconds))
  }

  const handleApply = (): void => {
    if (!canUse) return
    onApply(value)
    onClose()
  }

  // 关闭时整个面板卸载，DOM 中不保留生成结果。
  if (!open) return null

  return (
    <Modal
      open={open}
      title="生成密码"
      okText="填入"
      cancelText="关闭"
      onOk={handleApply}
      onCancel={onClose}
      okButtonProps={{ disabled: !canUse }}
    >
      <Space direction="vertical" style={{ width: '100%' }} size="middle">
        <Input
          aria-label="生成的密码"
          readOnly
          value={value}
          style={{ fontFamily: 'monospace', fontSize: 16 }}
        />

        {error ? <Alert type="error" showIcon message={error} /> : null}

        <Space wrap>
          <Button onClick={() => void generate(options)} loading={generating}>
            重新生成
          </Button>
          <Button onClick={() => void handleCopy()} disabled={!canUse}>
            复制
          </Button>
        </Space>

        <Space wrap>
          <Typography.Text>长度</Typography.Text>
          <InputNumber
            aria-label="密码长度"
            min={PASSWORD_GENERATOR_MIN_LENGTH}
            max={PASSWORD_GENERATOR_MAX_LENGTH}
            value={options.length}
            onChange={(next) =>
              setOptions((current) => ({
                ...current,
                length: typeof next === 'number' ? next : PASSWORD_GENERATOR_MIN_LENGTH
              }))
            }
          />
        </Space>

        <Space wrap>
          {CHARSET_TOGGLES.map(({ key, label }) => (
            <Checkbox
              key={key}
              checked={options[key]}
              onChange={(event) =>
                setOptions((current) => ({ ...current, [key]: event.target.checked }))
              }
            >
              {label}
            </Checkbox>
          ))}
        </Space>

        <Checkbox
          checked={options.excludeAmbiguous}
          onChange={(event) =>
            setOptions((current) => ({ ...current, excludeAmbiguous: event.target.checked }))
          }
        >
          排除易混淆字符（O、0、o、I、l、1）
        </Checkbox>
      </Space>
    </Modal>
  )
}
