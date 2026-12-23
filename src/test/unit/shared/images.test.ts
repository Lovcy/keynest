import { describe, expect, it } from 'vitest'
import {
  IMAGE_MAX_BYTES,
  SVG_MAX_BYTES,
  base64ToBytes,
  bytesToBase64,
  getTotalImageBytes,
  imageAssetToDataUrl,
  inspectImageBytes,
  validateSvgContent
} from '@shared/images'
import type { ImageAsset } from '@shared/types/vault'

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff]
const WEBP_SIGNATURE = [0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]

function bytesOf(values: readonly number[]): Uint8Array {
  return new Uint8Array(values)
}

function textBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text)
}

const SAFE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g"/></defs><rect fill="url(#g)"/></svg>'

describe('图片内容识别', () => {
  it('识别 PNG、JPEG 与 WebP 文件头', () => {
    expect(inspectImageBytes(bytesOf(PNG_SIGNATURE))).toMatchObject({
      ok: true,
      mime: 'image/png'
    })
    expect(inspectImageBytes(bytesOf(JPEG_SIGNATURE))).toMatchObject({
      ok: true,
      mime: 'image/jpeg'
    })
    expect(inspectImageBytes(bytesOf(WEBP_SIGNATURE))).toMatchObject({
      ok: true,
      mime: 'image/webp'
    })
  })

  it('识别合法 SVG 并允许内部片段引用', () => {
    expect(inspectImageBytes(textBytes(SAFE_SVG), 'image/svg+xml')).toMatchObject({
      ok: true,
      mime: 'image/svg+xml'
    })
    expect(validateSvgContent('<svg><use href="#icon"/></svg>')).toBe(true)
  })

  it('拒绝伪装格式与 MIME 不一致', () => {
    expect(inspectImageBytes(textBytes('not an image'))).toEqual({
      ok: false,
      code: 'E_IMAGE_UNSUPPORTED'
    })
    expect(inspectImageBytes(bytesOf(PNG_SIGNATURE), 'image/jpeg')).toEqual({
      ok: false,
      code: 'E_IMAGE_UNSUPPORTED'
    })
    expect(inspectImageBytes(bytesOf(JPEG_SIGNATURE), 'image/jpg')).toMatchObject({
      ok: true,
      mime: 'image/jpeg'
    })
  })

  it('拒绝超限图片与超限 SVG', () => {
    const largePng = new Uint8Array(IMAGE_MAX_BYTES + 1)
    largePng.set(PNG_SIGNATURE)
    expect(inspectImageBytes(largePng)).toEqual({ ok: false, code: 'E_IMAGE_TOO_LARGE' })

    const largeSvg = textBytes(`<svg>${' '.repeat(SVG_MAX_BYTES)}</svg>`)
    expect(inspectImageBytes(largeSvg)).toEqual({ ok: false, code: 'E_IMAGE_TOO_LARGE' })
  })

  it('拒绝恶意 SVG 内容', () => {
    const malicious = [
      '<svg><script>alert(1)</script></svg>',
      '<svg onload="alert(1)"/>',
      '<svg><a href="javascript:alert(1)">x</a></svg>',
      '<svg><foreignObject/></svg>',
      '<svg><iframe/></svg>',
      '<svg><image href="https://example.test/a.png"/></svg>',
      '<!DOCTYPE svg><svg/>',
      '<svg><style>@import "https://example.test/a.css";</style></svg>',
      '<svg><use xlink:href="https://example.test/icon.svg"/></svg>',
      '<svg><style>rect{fill:url(https://example.test/a.svg)}</style></svg>'
    ]
    for (const content of malicious) {
      expect(validateSvgContent(content)).toBe(false)
      expect(inspectImageBytes(textBytes(content))).toEqual({
        ok: false,
        code: 'E_IMAGE_UNSUPPORTED'
      })
    }
  })
})

describe('base64 与图片资源辅助', () => {
  it('字节与 base64 往返一致', () => {
    const bytes = new Uint8Array([0, 1, 2, 253, 254, 255])
    const encoded = bytesToBase64(bytes)
    expect(encoded).toBe('AAEC/f7/')
    expect(Array.from(base64ToBytes(encoded) ?? [])).toEqual(Array.from(bytes))
  })

  it('拒绝非法 base64', () => {
    expect(base64ToBytes('***')).toBeNull()
    expect(base64ToBytes('abc')).toBeNull()
    expect(base64ToBytes('ab=c')).toBeNull()
  })

  it('生成 data URL 并统计总字节数', () => {
    expect(imageAssetToDataUrl({ mime: 'image/png', data: 'AAEC' })).toBe(
      'data:image/png;base64,AAEC'
    )

    const images: Record<string, ImageAsset> = {
      a: {
        id: 'a',
        mime: 'image/png',
        size: 3,
        sha256: 'a',
        data: 'AAEC',
        createdAt: '2026-12-17T00:00:00.000Z'
      },
      b: {
        id: 'b',
        mime: 'image/png',
        size: 5,
        sha256: 'b',
        data: 'AAECAwQ=',
        createdAt: '2026-12-17T00:00:00.000Z'
      }
    }
    expect(getTotalImageBytes(images)).toBe(8)
  })
})
