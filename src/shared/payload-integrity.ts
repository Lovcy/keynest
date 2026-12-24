import { getAllowedTypeFieldKeys } from './credentials'
import {
  IMAGE_MAX_BYTES,
  IMAGE_MIME_TYPES,
  IMAGE_TOTAL_MAX_BYTES,
  SVG_MAX_BYTES,
  getTotalImageBytes
} from './images'
import type { ImageMime, VaultPayload } from './types/vault'
import { normalizeOptionalUrl } from './url'
import { normalizeTaxonomyName } from './taxonomy'

function hasDuplicateIds(items: readonly { id: string }[]): boolean {
  const ids = new Set<string>()
  return items.some((item) => {
    if (ids.has(item.id)) return true
    ids.add(item.id)
    return false
  })
}

function hasDuplicateNames(items: readonly { name: string }[]): boolean {
  const names = new Set<string>()
  return items.some((item) => {
    const key = normalizeTaxonomyName(item.name)
    if (names.has(key)) return true
    names.add(key)
    return false
  })
}

function hasValidImages(payload: VaultPayload): boolean {
  if (getTotalImageBytes(payload.images) > IMAGE_TOTAL_MAX_BYTES) return false

  return Object.entries(payload.images).every(([key, image]) => {
    if (key !== image.id || image.id !== image.sha256) return false
    if (!IMAGE_MIME_TYPES.includes(image.mime as ImageMime)) return false
    if (image.data.length === 0) return false
    if (image.size > IMAGE_MAX_BYTES) return false
    if (image.mime === 'image/svg+xml' && image.size > SVG_MAX_BYTES) return false
    return true
  })
}

function hasValidCredentials(payload: VaultPayload): boolean {
  const categoryIds = new Set(payload.categories.map((category) => category.id))
  const tagIds = new Set(payload.tags.map((tag) => tag.id))
  const imageIds = new Set(Object.keys(payload.images))

  if (hasDuplicateIds(payload.credentials)) return false

  return payload.credentials.every((credential) => {
    if (normalizeOptionalUrl(credential.url) === null) return false
    if (credential.categoryId !== null && !categoryIds.has(credential.categoryId)) return false
    if (credential.imageId !== null && !imageIds.has(credential.imageId)) return false

    if (credential.tagIds.length > 20) return false
    if (new Set(credential.tagIds).size !== credential.tagIds.length) return false
    if (credential.tagIds.some((tagId) => !tagIds.has(tagId))) return false

    const allowedFields = new Set(getAllowedTypeFieldKeys(credential.type))
    if (Object.keys(credential.typeFields).some((key) => !allowedFields.has(key))) return false

    if (hasDuplicateIds(credential.items)) return false
    if (credential.items.filter((item) => item.isDefault).length > 1) return false

    return true
  })
}

export function validatePayloadConsistency(payload: VaultPayload): boolean {
  if (hasDuplicateIds(payload.categories)) return false
  if (hasDuplicateIds(payload.tags)) return false
  if (hasDuplicateNames(payload.categories)) return false
  if (hasDuplicateNames(payload.tags)) return false
  if (!hasValidImages(payload)) return false
  if (!hasValidCredentials(payload)) return false
  return true
}

export function pruneUnusedImages(payload: VaultPayload): VaultPayload {
  // 回收站中的凭据仍可能恢复，其图片引用必须保留，否则恢复时图片已丢失。
  const referenced = [...payload.credentials, ...payload.trash.map((entry) => entry.credential)]
  const usedImageIds = new Set(
    referenced
      .map((credential) => credential.imageId)
      .filter((imageId): imageId is string => imageId !== null)
  )
  const entries = Object.entries(payload.images).filter(([imageId]) => usedImageIds.has(imageId))
  if (entries.length === Object.keys(payload.images).length) return payload
  return { ...payload, images: Object.fromEntries(entries) }
}
