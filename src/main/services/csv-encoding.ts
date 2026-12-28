import { isUtf8 } from 'node:buffer'

/**
 * CSV 文本解码。
 *
 * 导出模板写入的是带 BOM 的 UTF-8，但 Excel 在中文 Windows 上「另存为 → CSV」默认
 * 落成 ANSI（GBK/GB2312）并丢掉 BOM，用户填完再导入就会因表头乱码被判定为不支持
 * 的格式。这里按 BOM 与 UTF-8 合法性自动识别，覆盖四种实际会遇到的形态：
 *
 * 1. UTF-8（带或不带 BOM）
 * 2. UTF-16LE / UTF-16BE（Excel「Unicode 文本」导出）
 * 3. GB18030（GBK / GB2312 的超集，覆盖简体中文 Windows 的 ANSI 编码）
 *
 * 判定顺序很重要：UTF-16LE 的中文文本字节往往也是合法 ASCII，若先按 UTF-8 判定
 * 会被解成乱码，所以先按 BOM 判断。
 */
export type CsvEncoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'gb18030'

export interface DecodedCsvText {
  text: string
  /** 实际采用的编码，用于测试与问题排查；不写入日志。 */
  encoding: CsvEncoding
}

const UTF8_BOM = [0xef, 0xbb, 0xbf] as const
const UTF16LE_BOM = [0xff, 0xfe] as const
const UTF16BE_BOM = [0xfe, 0xff] as const

function startsWith(bytes: Buffer, prefix: readonly number[]): boolean {
  if (bytes.length < prefix.length) return false
  return prefix.every((value, index) => bytes[index] === value)
}

/** 用 `fatal` 解码器判断字节是否是合法 UTF-8，避免依赖 ICU 是否可用。 */
function looksLikeUtf8(bytes: Buffer): boolean {
  if (isUtf8(bytes)) return true
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return true
  } catch {
    return false
  }
}

function decode(bytes: Buffer, encoding: CsvEncoding): DecodedCsvText {
  try {
    // TextDecoder 默认忽略并剥离 BOM（ignoreBOM: false），返回值不含 U+FEFF。
    return { text: new TextDecoder(encoding).decode(bytes), encoding }
  } catch {
    // 运行时不认识该编码（理论上不会发生）时退回 UTF-8，保持与旧行为一致。
    return { text: bytes.toString('utf8'), encoding: 'utf-8' }
  }
}

export function decodeCsvText(bytes: Buffer): DecodedCsvText {
  if (startsWith(bytes, UTF8_BOM)) return decode(bytes, 'utf-8')
  if (startsWith(bytes, UTF16LE_BOM)) return decode(bytes, 'utf-16le')
  if (startsWith(bytes, UTF16BE_BOM)) return decode(bytes, 'utf-16be')
  if (looksLikeUtf8(bytes)) return decode(bytes, 'utf-8')
  return decode(bytes, 'gb18030')
}
