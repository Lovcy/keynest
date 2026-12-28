import { describe, expect, it, beforeEach } from 'vitest'
import {
  grantVaultPath,
  isVaultFilePath,
  isVaultPathGranted,
  normalizeVaultPath,
  resetVaultPathGrants,
  sanitizeVaultFileName,
  suggestVaultPath
} from '../../../main/services/paths'

beforeEach(() => {
  resetVaultPathGrants()
})

describe('路径授权', () => {
  it('只允许登记过的路径', () => {
    expect(isVaultPathGranted('C:/vaults/a.vault')).toBe(false)
    grantVaultPath('C:/vaults/a.vault')
    expect(isVaultPathGranted('C:/vaults/a.vault')).toBe(true)
  })

  it('规范化路径后再比较', () => {
    grantVaultPath('C:/vaults/./a.vault')
    expect(isVaultPathGranted('C:/vaults/a.vault')).toBe(true)
  })

  it('重置后授权清空', () => {
    grantVaultPath('C:/vaults/a.vault')
    resetVaultPathGrants()
    expect(isVaultPathGranted('C:/vaults/a.vault')).toBe(false)
  })
})

describe('路径工具', () => {
  it('识别 .vault 扩展名', () => {
    expect(isVaultFilePath('a.vault')).toBe(true)
    expect(isVaultFilePath('a.VAULT')).toBe(true)
    expect(isVaultFilePath('a.bak')).toBe(false)
  })

  it('清理非法文件名字符', () => {
    expect(sanitizeVaultFileName('我的:密码库*?.vault')).toBe('我的_密码库__.vault')
    expect(sanitizeVaultFileName('   ')).toBe('我的密码库')
  })

  it('建议路径位于默认目录并带 .vault 后缀', () => {
    const path = suggestVaultPath('我的密码库')
    expect(path.endsWith('我的密码库.vault')).toBe(true)
    expect(path).toContain('Documents')
  })

  it('normalizeVaultPath 返回绝对路径', () => {
    expect(normalizeVaultPath('C:/vaults/../vaults/a.vault')).toMatch(/vaults[\\/]a\.vault$/)
  })
})
