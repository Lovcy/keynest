import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { bytesToBase64 } from '@shared/images'
import type { ImageAsset, VaultPayload } from '@shared/types/vault'
import { verifyPayloadImages } from '../../../main/services/payload-integrity'

const NOW = '2026-12-17T00:00:00.000Z'
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])

function hashOf(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

function imageAsset(bytes: Uint8Array, mime: ImageAsset['mime'] = 'image/png'): ImageAsset {
  const id = hashOf(bytes)
  return {
    id,
    mime,
    size: bytes.byteLength,
    sha256: id,
    data: bytesToBase64(bytes),
    createdAt: NOW
  }
}

function payloadWith(image: ImageAsset): VaultPayload {
  return {
    trash: [],
    schemaVersion: 4,
    vault: {
      id: '55555555-5555-4555-8555-555555555555',
      name: '测试密码库',
      createdAt: NOW,
      updatedAt: NOW,
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    categories: [],
    tags: [],
    images: { [image.id]: image },
    credentials: []
  }
}

describe('主进程图片完整性校验', () => {
  it('接受哈希、大小和格式一致的图片', () => {
    expect(verifyPayloadImages(payloadWith(imageAsset(PNG_BYTES)))).toBe(true)
  })

  it('拒绝哈希不符、大小不符与非法 base64', () => {
    const image = imageAsset(PNG_BYTES)
    expect(verifyPayloadImages(payloadWith({ ...image, sha256: 'b'.repeat(64) }))).toBe(false)
    expect(verifyPayloadImages(payloadWith({ ...image, size: image.size + 1 }))).toBe(false)
    expect(verifyPayloadImages(payloadWith({ ...image, data: '***' }))).toBe(false)
  })

  it('拒绝内容与声明 MIME 不一致的图片', () => {
    const image = imageAsset(PNG_BYTES)
    expect(verifyPayloadImages(payloadWith({ ...image, mime: 'image/jpeg' }))).toBe(false)
  })

  it('拒绝包含脚本的 SVG', () => {
    const svg = new TextEncoder().encode('<svg><script>alert(1)</script></svg>')
    expect(verifyPayloadImages(payloadWith(imageAsset(svg, 'image/svg+xml')))).toBe(false)
  })
})
