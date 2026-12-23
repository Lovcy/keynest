import type { ImageAsset, ImageMime } from './types/vault'

export const IMAGE_MAX_BYTES = 2 * 1024 * 1024
export const SVG_MAX_BYTES = 512 * 1024
export const IMAGE_TOTAL_MAX_BYTES = 100 * 1024 * 1024

export const IMAGE_MIME_TYPES: readonly ImageMime[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml'
]

export type ImageInspection =
  | { ok: true; mime: ImageMime; size: number }
  | { ok: false; code: 'E_IMAGE_UNSUPPORTED' | 'E_IMAGE_TOO_LARGE' }

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const BASE64_LOOKUP = new Map<string, number>(
  [...BASE64_ALPHABET].map((character, index) => [character, index])
)

function startsWithBytes(bytes: Uint8Array, signature: readonly number[]): boolean {
  if (bytes.length < signature.length) return false
  return signature.every((value, index) => bytes[index] === value)
}

function detectImageMime(bytes: Uint8Array): ImageMime | null {
  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'image/png'
  }
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (
    bytes.length >= 12 &&
    startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp'
  }

  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes).trimStart()
  if (/^(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(text)) {
    return 'image/svg+xml'
  }
  return null
}

export function normalizeImageMime(mime: string): string {
  const base = mime.split(';', 1)[0].trim().toLowerCase()
  return base === 'image/jpg' ? 'image/jpeg' : base
}

export function validateSvgContent(text: string): boolean {
  const content = (text.codePointAt(0) === 0xfeff ? text.slice(1) : text).toLowerCase()
  if (!/<svg[\s>]/.test(content)) return false

  const forbidden = [
    /<\s*script\b/,
    /<\s*foreignobject\b/,
    /<\s*iframe\b/,
    /<\s*image\b/,
    /<!entity\b/,
    /<!doctype\b/,
    /\bon[a-z0-9_-]+\s*=/,
    /javascript\s*:/,
    /@import\b/
  ]
  if (forbidden.some((pattern) => pattern.test(content))) return false

  const hrefPattern = /\b(?:xlink:)?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi
  let match: RegExpExecArray | null
  while ((match = hrefPattern.exec(text)) !== null) {
    const value = (match[1] ?? match[2] ?? match[3] ?? '').trim()
    if (!value.startsWith('#')) return false
  }

  if (/url\s*\(\s*['"]?\s*(?:https?:|data:|javascript:|file:)/i.test(text)) return false
  return true
}

export function inspectImageBytes(bytes: Uint8Array, declaredMime = ''): ImageInspection {
  const size = bytes.byteLength
  if (size === 0) return { ok: false, code: 'E_IMAGE_UNSUPPORTED' }
  if (size > IMAGE_MAX_BYTES) return { ok: false, code: 'E_IMAGE_TOO_LARGE' }

  const detected = detectImageMime(bytes)
  if (!detected) return { ok: false, code: 'E_IMAGE_UNSUPPORTED' }

  if (declaredMime !== '') {
    const normalized = normalizeImageMime(declaredMime)
    if (!IMAGE_MIME_TYPES.includes(normalized as ImageMime) || normalized !== detected) {
      return { ok: false, code: 'E_IMAGE_UNSUPPORTED' }
    }
  }

  if (detected === 'image/svg+xml') {
    if (size > SVG_MAX_BYTES) return { ok: false, code: 'E_IMAGE_TOO_LARGE' }
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
    if (!validateSvgContent(text)) return { ok: false, code: 'E_IMAGE_UNSUPPORTED' }
  }

  return { ok: true, mime: detected, size }
}

export function bytesToBase64(bytes: Uint8Array): string {
  let output = ''
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index]
    const second = index + 1 < bytes.length ? bytes[index + 1] : 0
    const third = index + 2 < bytes.length ? bytes[index + 2] : 0
    const combined = (first << 16) | (second << 8) | third

    output += BASE64_ALPHABET[(combined >> 18) & 0x3f]
    output += BASE64_ALPHABET[(combined >> 12) & 0x3f]
    output += index + 1 < bytes.length ? BASE64_ALPHABET[(combined >> 6) & 0x3f] : '='
    output += index + 2 < bytes.length ? BASE64_ALPHABET[combined & 0x3f] : '='
  }
  return output
}

export function base64ToBytes(value: string): Uint8Array | null {
  if (value.length === 0) return new Uint8Array(0)
  if (value.length % 4 !== 0) return null
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(value)) return null

  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0
  const output = new Uint8Array((value.length / 4) * 3 - padding)
  let outputIndex = 0

  for (let index = 0; index < value.length; index += 4) {
    const chunk = value.slice(index, index + 4)
    const values = [...chunk].map((character) =>
      character === '=' ? 0 : BASE64_LOOKUP.get(character)
    )
    if (values.some((item) => item === undefined)) return null

    const [first, second, third, fourth] = values as number[]
    const combined = (first << 18) | (second << 12) | (third << 6) | fourth

    if (outputIndex < output.length) output[outputIndex++] = (combined >> 16) & 0xff
    if (outputIndex < output.length) output[outputIndex++] = (combined >> 8) & 0xff
    if (outputIndex < output.length) output[outputIndex++] = combined & 0xff
  }

  return output
}

export function imageAssetToDataUrl(asset: Pick<ImageAsset, 'mime' | 'data'>): string {
  return `data:${asset.mime};base64,${asset.data}`
}

export function getTotalImageBytes(images: Record<string, ImageAsset>): number {
  return Object.values(images).reduce((total, image) => total + image.size, 0)
}
