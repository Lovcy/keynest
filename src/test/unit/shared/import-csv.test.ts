import { describe, expect, it } from 'vitest'
import { parseCsv } from '../../../shared/import/csv'

function rowsOf(result: ReturnType<typeof parseCsv>): string[][] {
  return result.flatMap((entry) => (entry.status === 'row' ? [entry.fields] : []))
}

describe('parseCsv', () => {
  it('解析逗号分隔的简单表格', () => {
    const result = parseCsv('name,url\n示例,https://example.com')
    expect(rowsOf(result)).toEqual([
      ['name', 'url'],
      ['示例', 'https://example.com']
    ])
  })

  it('保留行号，表头为第 1 行', () => {
    const result = parseCsv('a,b\n1,2\n3,4')
    expect(result).toEqual([
      { status: 'row', line: 1, fields: ['a', 'b'] },
      { status: 'row', line: 2, fields: ['1', '2'] },
      { status: 'row', line: 3, fields: ['3', '4'] }
    ])
  })

  it('引号包裹的字段保留内嵌逗号', () => {
    expect(rowsOf(parseCsv('a,b\n"x,y",z'))).toEqual([
      ['a', 'b'],
      ['x,y', 'z']
    ])
  })

  it('引号包裹的字段保留内嵌换行', () => {
    const result = parseCsv('a,b\n"第一行\n第二行",z')
    expect(rowsOf(result)).toEqual([
      ['a', 'b'],
      ['第一行\n第二行', 'z']
    ])
    // 内嵌换行不增加数据行，但行号要跟着走。
    expect(result[1]).toMatchObject({ line: 2 })
  })

  it('两个连续双引号还原为一个双引号', () => {
    expect(rowsOf(parseCsv('a\n"他说""你好"""'))).toEqual([['a'], ['他说"你好"']])
  })

  it('去掉 UTF-8 BOM', () => {
    const result = parseCsv('\uFEFFname,url\n示例,https://example.com')
    expect(rowsOf(result)[0]).toEqual(['name', 'url'])
  })

  it('兼容 CRLF 行尾', () => {
    const result = parseCsv('a,b\r\n1,2\r\n3,4')
    expect(rowsOf(result)).toEqual([
      ['a', 'b'],
      ['1', '2'],
      ['3', '4']
    ])
    expect(result.map((entry) => entry.line)).toEqual([1, 2, 3])
  })

  it('兼容单独的 CR 行尾', () => {
    expect(rowsOf(parseCsv('a,b\r1,2'))).toEqual([
      ['a', 'b'],
      ['1', '2']
    ])
  })

  it('跳过空行与只有空白的行', () => {
    const result = parseCsv('a,b\n1,2\n\n   \n3,4\n')
    expect(rowsOf(result)).toEqual([
      ['a', 'b'],
      ['1', '2'],
      ['3', '4']
    ])
    expect(result.map((entry) => entry.line)).toEqual([1, 2, 5])
  })

  it('单列表格按一列解析', () => {
    expect(rowsOf(parseCsv('name\n示例'))).toEqual([['name'], ['示例']])
  })

  it('保留字段首尾空格与前导零', () => {
    expect(rowsOf(parseCsv('a,b\n 001234 , x '))).toEqual([
      ['a', 'b'],
      [' 001234 ', ' x ']
    ])
  })

  it('引号未闭合时该行报错且继续解析后续行', () => {
    const result = parseCsv('a,b\n"坏行,2\n3,4')
    expect(result).toEqual([
      { status: 'row', line: 1, fields: ['a', 'b'] },
      { status: 'error', line: 2, reason: 'E_IMPORT_ROW_MALFORMED' }
    ])
  })

  it('引号闭合后紧跟其他字符时该行报错', () => {
    const result = parseCsv('a,b\n"x"y,2\n3,4')
    expect(result).toEqual([
      { status: 'row', line: 1, fields: ['a', 'b'] },
      { status: 'error', line: 2, reason: 'E_IMPORT_ROW_MALFORMED' },
      { status: 'row', line: 3, fields: ['3', '4'] }
    ])
  })

  it('空字符串返回空结果', () => {
    expect(parseCsv('')).toEqual([])
  })

  it('只有表头时返回一行', () => {
    expect(rowsOf(parseCsv('a,b'))).toEqual([['a', 'b']])
  })

  it('字段为空时保留空字符串', () => {
    expect(rowsOf(parseCsv('a,b,c\n1,,3'))).toEqual([
      ['a', 'b', 'c'],
      ['1', '', '3']
    ])
  })
})
