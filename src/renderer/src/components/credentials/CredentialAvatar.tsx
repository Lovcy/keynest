import { Avatar } from 'antd'
import { imageAssetToDataUrl } from '@shared/images'
import type { ImageAsset } from '@shared/types/vault'

export interface CredentialAvatarProps {
  name: string
  image: ImageAsset | null
  size?: number
}

export function CredentialAvatar({ name, image, size = 44 }: CredentialAvatarProps) {
  if (image) {
    return (
      <img
        className="credential-avatar"
        src={imageAssetToDataUrl(image)}
        alt=""
        width={size}
        height={size}
        style={{ width: size, height: size, objectFit: 'cover', borderRadius: 10 }}
      />
    )
  }

  const initial = name.trim().charAt(0).toUpperCase() || '?'
  return (
    <Avatar
      className="credential-avatar"
      shape="square"
      size={size}
      style={{
        background: 'var(--brass-100)',
        color: 'var(--brass-700)',
        fontWeight: 600,
        borderRadius: 10,
        fontSize: size * 0.42
      }}
    >
      {initial}
    </Avatar>
  )
}
