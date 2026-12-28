import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function readSource(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), 'utf8')
}

/** 去掉注释，避免文档里对禁用项的说明被误判为实现。 */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
}

const GENERATOR_SOURCE = 'src/shared/password-generator.ts'
const HANDLER_SOURCE = 'src/main/ipc/actions.ts'

describe('密码生成器安全边界', () => {
  it('生成器不使用 Math.random', () => {
    expect(stripComments(readSource(GENERATOR_SOURCE))).not.toMatch(/Math\.random/)
  })

  it('生成器不引入 Node 或 Electron', () => {
    const source = readSource(GENERATOR_SOURCE)
    for (const specifier of [
      "from 'node:",
      'from "node:',
      "require('node:",
      "from 'electron'",
      'from "electron"'
    ]) {
      expect(source).not.toContain(specifier)
    }
  })

  it('生成路径不写日志', () => {
    for (const file of [GENERATOR_SOURCE, HANDLER_SOURCE]) {
      const source = readSource(file)
      expect(source).not.toMatch(/logger|logEvent|console\.(log|info|warn|error)/)
    }
  })

  it('生成路径不接触密码库文件与密钥', () => {
    const source = readSource(HANDLER_SOURCE)
    expect(source).not.toMatch(/vault-file|writeFileAtomic|dek|kek/i)
  })
})
