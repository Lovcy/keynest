import type { ErrorCode } from '@shared/error-codes'
import {
  IMAGE_MAX_BYTES,
  IMAGE_TOTAL_MAX_BYTES,
  bytesToBase64,
  getTotalImageBytes,
  inspectImageBytes
} from '@shared/images'
import type { ImageAsset } from '@shared/types/vault'

export type ImageAssetErrorCode = Extract<ErrorCode, 'E_IMAGE_UNSUPPORTED' | 'E_IMAGE_TOO_LARGE'>

export type ImageAssetResult =
  { ok: true; asset: ImageAsset } | { ok: false; code: ImageAssetErrorCode }

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('')
}

export async function createImageAsset(
  file: File,
  existingImages: Record<string, ImageAsset> = {}
): Promise<ImageAssetResult> {
  if (file.size > IMAGE_MAX_BYTES) {
    return { ok: false, code: 'E_IMAGE_TOO_LARGE' }
  }

  let bytes: Uint8Array
  try {
    bytes = new Uint8Array(await file.arrayBuffer())
  } catch {
    return { ok: false, code: 'E_IMAGE_UNSUPPORTED' }
  }

  const inspection = inspectImageBytes(bytes, file.type)
  if (!inspection.ok) return { ok: false, code: inspection.code }

  if (getTotalImageBytes(existingImages) + inspection.size > IMAGE_TOTAL_MAX_BYTES) {
    return { ok: false, code: 'E_IMAGE_TOO_LARGE' }
  }

  const digestInput = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(digestInput).set(bytes)
  const digest = await globalThis.crypto.subtle.digest('SHA-256', digestInput)
  const id = toHex(new Uint8Array(digest))
  const existing = existingImages[id]
  if (existing) return { ok: true, asset: existing }

  return {
    ok: true,
    asset: {
      id,
      mime: inspection.mime,
      size: inspection.size,
      sha256: id,
      data: bytesToBase64(bytes),
      createdAt: new Date().toISOString()
    }
  }
}
