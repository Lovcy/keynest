import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BRIDGE_REQUEST_TYPES } from '@shared/types/bridge'

function readDoc(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), 'utf8')
}

describe('桥接文档与协议一致', () => {
  it('docs/BROWSER_BRIDGE.md 列出全部桥接消息类型', () => {
    const doc = readDoc('docs/BROWSER_BRIDGE.md')

    for (const type of BRIDGE_REQUEST_TYPES) {
      expect(doc, `文档缺少消息类型 ${type}`).toContain(`\`${type}\``)
    }
  })

  it('docs/BROWSER_EXTENSION.md 不再声明「不做从浏览器保存」', () => {
    const doc = readDoc('docs/BROWSER_EXTENSION.md')

    expect(doc).not.toContain('不做「从浏览器保存到密码库」')
    expect(doc).toContain('SAVE_CREDENTIAL')
  })
})
