// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IMAGE_TOTAL_MAX_BYTES } from '@shared/images'
import type { ImageAsset } from '@shared/types/vault'
import { createImageAsset } from '../../../renderer/src/services/image-assets'

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])
const SVG_BYTES = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>'
)

beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('渲染层图片管线', () => {
  it('读取 PNG、计算哈希并生成 ImageAsset', async () => {
    const file = new File([PNG_BYTES], 'logo.png', { type: 'image/png' })
    const result = await createImageAsset(file)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.asset.mime).toBe('image/png')
    expect(result.asset.size).toBe(PNG_BYTES.byteLength)
    expect(result.asset.id).toMatch(/^[a-f0-9]{64}$/)
    expect(result.asset.sha256).toBe(result.asset.id)
    expect(result.asset.data).toBeTruthy()
  })

  it('相同内容复用已有资源', async () => {
    const file = new File([PNG_BYTES], 'logo.png', { type: 'image/png' })
    const first = await createImageAsset(file)
    expect(first.ok).toBe(true)
    if (!first.ok) return

    const second = await createImageAsset(file, { [first.asset.id]: first.asset })
    expect(second.ok).toBe(true)
    if (!second.ok) return
    expect(second.asset).toBe(first.asset)
  })

  it('接受合法 SVG 并拒绝恶意 SVG', async () => {
    const svg = await createImageAsset(new File([SVG_BYTES], 'logo.svg', { type: 'image/svg+xml' }))
    expect(svg.ok).toBe(true)
    if (svg.ok) expect(svg.asset.mime).toBe('image/svg+xml')

    const malicious = new TextEncoder().encode('<svg><script>alert(1)</script></svg>')
    const rejected = await createImageAsset(
      new File([malicious], 'bad.svg', { type: 'image/svg+xml' })
    )
    expect(rejected).toEqual({ ok: false, code: 'E_IMAGE_UNSUPPORTED' })
  })

  it('拒绝伪装格式、超限单图与超限总量', async () => {
    const fake = await createImageAsset(
      new File(['not-an-image'], 'fake.png', { type: 'image/png' })
    )
    expect(fake).toEqual({ ok: false, code: 'E_IMAGE_UNSUPPORTED' })

    const tooLargeFile = new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'large.png', {
      type: 'image/png'
    })
    const tooLarge = await createImageAsset(tooLargeFile)
    expect(tooLarge).toEqual({ ok: false, code: 'E_IMAGE_TOO_LARGE' })

    const nearlyFull: Record<string, ImageAsset> = {
      ['a'.repeat(64)]: {
        id: 'a'.repeat(64),
        mime: 'image/png',
        size: IMAGE_TOTAL_MAX_BYTES,
        sha256: 'a'.repeat(64),
        data: 'AAEC',
        createdAt: '2026-12-17T00:00:00.000Z'
      }
    }
    const overTotal = await createImageAsset(
      new File([PNG_BYTES], 'logo.png', { type: 'image/png' }),
      nearlyFull
    )
    expect(overTotal).toEqual({ ok: false, code: 'E_IMAGE_TOO_LARGE' })
  })
})
