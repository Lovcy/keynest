import { describe, expect, it } from 'vitest'
import { decodeCsvText } from '../../../main/services/csv-encoding'

/** 简体中文 Windows 上 Excel「另存为 → CSV」产出的 GB18030 字节。 */
const GB18030_HEADER = Buffer.from(
  'c3fbb3c62ccdf8d6b72cd3c3bba7c3fb2cc3dcc2eb2cb1b8d7a22cb1eac7a92ccdbcb1ea',
  'hex'
)
const GB18030_NAME = Buffer.from('b2e2cad4b5bcc8eb', 'hex') // 「测试导入」

function toUtf16BE(text: string): Buffer {
  const le = Buffer.from(text, 'utf16le')
  const be = Buffer.alloc(le.length)
  for (let index = 0; index < le.length; index += 2) {
    be[index] = le[index + 1]
    be[index + 1] = le[index]
  }
  return be
}

const HEADER = '名称,网址,用户名,密码,备注,标签,图标'

describe('decodeCsvText', () => {
  it('识别带 BOM 的 UTF-8 并剥离 BOM', () => {
    const result = decodeCsvText(Buffer.from(`\uFEFF${HEADER}\r\n`, 'utf8'))
    expect(result.encoding).toBe('utf-8')
    expect(result.text).toBe(`${HEADER}\r\n`)
  })

  it('识别不带 BOM 的 UTF-8', () => {
    const result = decodeCsvText(Buffer.from(`${HEADER}\r\n`, 'utf8'))
    expect(result.encoding).toBe('utf-8')
    expect(result.text).toBe(`${HEADER}\r\n`)
  })

  it('识别纯 ASCII 为 UTF-8', () => {
    const result = decodeCsvText(Buffer.from('name,url\r\n'))
    expect(result.encoding).toBe('utf-8')
    expect(result.text).toBe('name,url\r\n')
  })

  it('识别 GB18030（Excel 中文 Windows 另存的 ANSI CSV）', () => {
    const bytes = Buffer.concat([GB18030_HEADER, Buffer.from('\r\n'), GB18030_NAME])
    const result = decodeCsvText(bytes)
    expect(result.encoding).toBe('gb18030')
    expect(result.text).toBe(`${HEADER}\r\n测试导入`)
  })

  it('识别带 BOM 的 UTF-16LE（Excel「Unicode 文本」）', () => {
    const bytes = Buffer.concat([
      Buffer.from([0xff, 0xfe]),
      Buffer.from(`${HEADER}\r\n`, 'utf16le')
    ])
    const result = decodeCsvText(bytes)
    expect(result.encoding).toBe('utf-16le')
    expect(result.text).toBe(`${HEADER}\r\n`)
  })

  it('识别带 BOM 的 UTF-16BE', () => {
    const bytes = Buffer.concat([Buffer.from([0xfe, 0xff]), toUtf16BE(`${HEADER}\r\n`)])
    const result = decodeCsvText(bytes)
    expect(result.encoding).toBe('utf-16be')
    expect(result.text).toBe(`${HEADER}\r\n`)
  })

  it('不会把 UTF-16LE 的中文误判为 UTF-8', () => {
    // UTF-16LE 的中文字节往往都是合法 ASCII，先按 BOM 判定才不会解成乱码。
    const bytes = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(HEADER, 'utf16le')])
    expect(decodeCsvText(bytes).text).toBe(HEADER)
  })

  it('空文件与只有 BOM 的文件都不抛错', () => {
    expect(decodeCsvText(Buffer.alloc(0))).toEqual({ text: '', encoding: 'utf-8' })
    expect(decodeCsvText(Buffer.from([0xef, 0xbb, 0xbf]))).toEqual({ text: '', encoding: 'utf-8' })
  })
})
