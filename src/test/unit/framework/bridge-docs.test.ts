import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BRIDGE_REQUEST_TYPES } from '@shared/types/bridge'

/**
 * 桥接文档放在 `docs/`，该目录不在版本控制内（见仓库根 `.gitignore`）。
 * 文件缺失时跳过而不是失败：克隆仓库的人没有这份文档，不应因此测试失败；
 * 有文档的人仍然享受这条一致性约束。
 */
function readDoc(relativePath: string): string | null {
  const absolute = resolve(process.cwd(), relativePath)
  if (!existsSync(absolute)) return null
  return readFileSync(absolute, 'utf8')
}

const BRIDGE_DOC = 'docs/BROWSER_BRIDGE.md'
const EXTENSION_DOC = 'docs/BROWSER_EXTENSION.md'

describe('桥接文档与协议一致', () => {
  it.skipIf(readDoc(BRIDGE_DOC) === null)('docs/BROWSER_BRIDGE.md 列出全部桥接消息类型', () => {
    const doc = readDoc(BRIDGE_DOC) ?? ''

    for (const type of BRIDGE_REQUEST_TYPES) {
      expect(doc, `文档缺少消息类型 ${type}`).toContain(`\`${type}\``)
    }
  })

  it.skipIf(readDoc(EXTENSION_DOC) === null)(
    'docs/BROWSER_EXTENSION.md 不再声明「不做从浏览器保存」',
    () => {
      const doc = readDoc(EXTENSION_DOC) ?? ''

      expect(doc).not.toContain('不做「从浏览器保存到密码库」')
      expect(doc).toContain('SAVE_CREDENTIAL')
    }
  )
})
