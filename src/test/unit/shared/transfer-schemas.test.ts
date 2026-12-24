import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  changePasswordInputSchema,
  decryptImportInputSchema,
  exportVaultInputSchema
} from '@shared/schemas/transfer'

function validPayload() {
  return {
    schemaVersion: 4,
    vault: {
      id: randomUUID(),
      name: '测试密码库',
      createdAt: '2026-12-19T00:00:00.000Z',
      updatedAt: '2026-12-19T00:00:00.000Z',
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    categories: [],
    tags: [],
    images: {},
    credentials: [],
    trash: []
  }
}

describe('导出入参', () => {
  it('接受自定义与主密码模式', () => {
    const base = {
      payload: validPayload(),
      targetPath: 'C:/vaults/backup.vault',
      exportPassword: 'password123'
    }
    expect(exportVaultInputSchema.safeParse({ ...base, passwordMode: 'custom' }).success).toBe(true)
    expect(exportVaultInputSchema.safeParse({ ...base, passwordMode: 'master' }).success).toBe(true)
  })

  it('拒绝短密码、空路径与非法模式', () => {
    const base = {
      payload: validPayload(),
      targetPath: 'C:/vaults/backup.vault',
      exportPassword: 'password123',
      passwordMode: 'custom'
    }
    expect(exportVaultInputSchema.safeParse({ ...base, exportPassword: 'short' }).success).toBe(
      false
    )
    expect(exportVaultInputSchema.safeParse({ ...base, targetPath: '' }).success).toBe(false)
    expect(exportVaultInputSchema.safeParse({ ...base, passwordMode: 'other' }).success).toBe(false)
    expect(
      exportVaultInputSchema.safeParse({ ...base, payload: { schemaVersion: 2 } }).success
    ).toBe(false)
  })
})

describe('导入解密与改密入参', () => {
  it('导入要求路径与密码非空', () => {
    expect(decryptImportInputSchema.safeParse({ path: 'C:/a.vault', password: 'x' }).success).toBe(
      true
    )
    expect(decryptImportInputSchema.safeParse({ path: '', password: 'x' }).success).toBe(false)
    expect(decryptImportInputSchema.safeParse({ path: 'C:/a.vault', password: '' }).success).toBe(
      false
    )
  })

  it('改密要求旧密码非空、新密码至少 8 字符', () => {
    expect(
      changePasswordInputSchema.safeParse({
        oldPassword: 'old-password',
        newPassword: 'new-password'
      }).success
    ).toBe(true)
    expect(
      changePasswordInputSchema.safeParse({ oldPassword: '', newPassword: 'new-password' }).success
    ).toBe(false)
    expect(
      changePasswordInputSchema.safeParse({ oldPassword: 'old-password', newPassword: 'short' })
        .success
    ).toBe(false)
  })
})
