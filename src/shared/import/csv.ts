/**
 * CSV 词法解析（RFC 4180 子集）。
 *
 * 只处理第三方密码管理器导出的固定格式，不追求完整方言：
 * 双引号包裹、内嵌逗号与换行、`""` 转义、UTF-8 BOM、CRLF/LF 行尾。
 * 字段值按原始字符串保留，不 trim、不转数字、不改大小写。
 *
 * 只依赖字符串与数组，`src/shared` 不引入 Node API。
 */
import type { ErrorCode } from '../error-codes'

export type CsvParseRow =
  | { status: 'row'; line: number; fields: string[] }
  | { status: 'error'; line: number; reason: ErrorCode }

const BOM = '\uFEFF'
const QUOTE = '"'
const COMMA = ','
const CR = '\r'
const LF = '\n'

function stripBom(text: string): string {
  return text.startsWith(BOM) ? text.slice(1) : text
}

function isBlankRow(fields: readonly string[]): boolean {
  return fields.every((field) => field.trim() === '')
}

/**
 * 逐行解析 CSV。
 *
 * 返回的行保留原始顺序与行号（从 1 开始，含表头行），便于把失败行定位回原文。
 * 全空行（空行或只有分隔符与空白）被跳过，不计入结果。
 * 引号未闭合、引号闭合后紧跟其他字符的行标记为 `E_IMPORT_ROW_MALFORMED`，
 * 不中止后续行的解析。
 */
export function parseCsv(input: string): CsvParseRow[] {
  const text = stripBom(input)
  const rows: CsvParseRow[] = []

  let rowFields: string[] = []
  let current = ''
  let fieldStarted = false
  let inQuotes = false
  let afterQuote = false
  let malformed = false

  let line = 1
  let rowStartLine = 1

  const endField = (): void => {
    rowFields.push(current)
    current = ''
    fieldStarted = false
    afterQuote = false
  }

  const endRow = (nextLine: number): void => {
    endField()
    if (!isBlankRow(rowFields)) {
      rows.push(
        malformed
          ? { status: 'error', line: rowStartLine, reason: 'E_IMPORT_ROW_MALFORMED' }
          : { status: 'row', line: rowStartLine, fields: rowFields }
      )
    }
    rowFields = []
    malformed = false
    rowStartLine = nextLine
  }

  let index = 0
  while (index < text.length) {
    const ch = text[index]

    if (inQuotes) {
      if (ch === QUOTE) {
        if (text[index + 1] === QUOTE) {
          current += QUOTE
          index += 2
          continue
        }
        inQuotes = false
        afterQuote = true
        index += 1
        continue
      }
      if (ch === CR) {
        current += LF
        line += 1
        index += text[index + 1] === LF ? 2 : 1
        continue
      }
      if (ch === LF) {
        current += LF
        line += 1
        index += 1
        continue
      }
      current += ch
      index += 1
      continue
    }

    if (afterQuote) {
      if (ch === COMMA) {
        endField()
        index += 1
        continue
      }
      if (ch === CR || ch === LF) {
        endRow(line + 1)
        line += 1
        index += ch === CR && text[index + 1] === LF ? 2 : 1
        continue
      }
      // 引号闭合后还有内容：整行判为格式错误，但继续读取以免丢失后续行。
      malformed = true
      current += ch
      index += 1
      continue
    }

    if (ch === QUOTE && !fieldStarted) {
      inQuotes = true
      fieldStarted = true
      index += 1
      continue
    }

    if (ch === COMMA) {
      endField()
      index += 1
      continue
    }

    if (ch === CR || ch === LF) {
      endRow(line + 1)
      line += 1
      index += ch === CR && text[index + 1] === LF ? 2 : 1
      continue
    }

    current += ch
    fieldStarted = true
    index += 1
  }

  if (inQuotes) malformed = true
  if (rowFields.length > 0 || current !== '' || fieldStarted || malformed) {
    endRow(line)
  }

  return rows
}
