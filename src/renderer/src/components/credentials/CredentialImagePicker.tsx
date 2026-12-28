import { Alert, Button, Space, Typography } from 'antd'
import { useRef, useState } from 'react'
import { ERROR_MESSAGES } from '@shared/error-codes'
import type { ErrorCode } from '@shared/error-codes'
import type { ImageAsset } from '@shared/types/vault'
import { createImageAsset } from '../../services/image-assets'
import { CredentialAvatar } from './CredentialAvatar'

export interface CredentialImagePickerProps {
  name: string
  image: ImageAsset | null
  images: Record<string, ImageAsset>
  onChange: (asset: ImageAsset | null) => void
}

export function CredentialImagePicker({
  name,
  image,
  images,
  onChange
}: CredentialImagePickerProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<ErrorCode | null>(null)
  const [busy, setBusy] = useState(false)

  const handleFile = async (file: File): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const result = await createImageAsset(file, images)
      if (!result.ok) {
        setError(result.code)
        return
      }
      onChange(result.asset)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Space direction="vertical" size="small" style={{ width: '100%' }}>
      <Space align="center" size="middle">
        <CredentialAvatar name={name} image={image} size={56} />
        <Space wrap>
          <Button
            onClick={() => inputRef.current?.click()}
            loading={busy}
            data-testid="credential-image-select"
          >
            {image ? '替换图片' : '选择图片'}
          </Button>
          {image ? (
            <Button danger type="text" onClick={() => onChange(null)}>
              删除图片
            </Button>
          ) : null}
        </Space>
      </Space>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        hidden
        data-testid="credential-image-input"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void handleFile(file)
        }}
      />
      {error ? <Alert type="error" showIcon message={ERROR_MESSAGES[error]} /> : null}
      <Typography.Text type="secondary">
        请勿上传包含密码、验证码、身份证等敏感内容的截图。图片仅随本地密码库加密保存。
      </Typography.Text>
    </Space>
  )
}
