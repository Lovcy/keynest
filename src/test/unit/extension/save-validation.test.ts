import { describe, expect, it } from 'vitest'
import { saveCredentialPayloadSchema } from '@shared/schemas/bridge'
import {
  SAVE_FIELD_ERRORS,
  SAVE_LIMITS,
  validateSaveForm
} from '../../../../extension/lib/save-validation'
import type { SaveFormInput } from '../../../../extension/lib/save-validation'

function input(overrides: Partial<SaveFormInput> = {}): SaveFormInput {
  return {
    name: '示例站点',
    username: 'alice',
    password: '001234',
    url: 'https://example.com',
    tagNames: ['工作'],
    ...overrides
  }
}

describe('validateSaveForm', () => {
  it('合法表单返回空错误', () => {
    expect(validateSaveForm(input())).toEqual({})
  })

  it('名称为空或只有空白时提示必填', () => {
    expect(validateSaveForm(input({ name: '' })).name).toBe(SAVE_FIELD_ERRORS.nameRequired)
    expect(validateSaveForm(input({ name: '   ' })).name).toBe(SAVE_FIELD_ERRORS.nameRequired)
  })

  it('名称按去除首尾空白后的长度判断上限', () => {
    const exact = '名'.repeat(SAVE_LIMITS.nameMaxLength)
    expect(validateSaveForm(input({ name: exact })).name).toBeUndefined()
    expect(validateSaveForm(input({ name: ` ${exact} ` })).name).toBeUndefined()
    expect(validateSaveForm(input({ name: '名'.repeat(SAVE_LIMITS.nameMaxLength + 1) })).name).toBe(
      SAVE_FIELD_ERRORS.nameTooLong
    )
  })

  it('用户名为空或超长时提示', () => {
    expect(validateSaveForm(input({ username: '' })).username).toBe(
      SAVE_FIELD_ERRORS.usernameRequired
    )
    expect(
      validateSaveForm(input({ username: 'a'.repeat(SAVE_LIMITS.usernameMaxLength) }))
    ).toEqual({})
    expect(
      validateSaveForm(input({ username: 'a'.repeat(SAVE_LIMITS.usernameMaxLength + 1) })).username
    ).toBe(SAVE_FIELD_ERRORS.usernameTooLong)
  })

  it('密码允许为空，超过上限时提示', () => {
    expect(validateSaveForm(input({ password: '' }))).toEqual({})
    expect(
      validateSaveForm(input({ password: '0'.repeat(SAVE_LIMITS.passwordMaxLength) }))
    ).toEqual({})
    expect(
      validateSaveForm(input({ password: '0'.repeat(SAVE_LIMITS.passwordMaxLength + 1) })).password
    ).toBe(SAVE_FIELD_ERRORS.passwordTooLong)
  })

  it('网站链接允许为空，合法链接通过校验', () => {
    expect(validateSaveForm(input({ url: '' }))).toEqual({})
    expect(validateSaveForm(input({ url: 'example.com' }))).toEqual({})
    expect(validateSaveForm(input({ url: 'http://localhost:3000' }))).toEqual({})
    expect(validateSaveForm(input({ url: '  https://example.com  ' }))).toEqual({})
  })

  it.each([
    'javascript:alert(1)',
    'data:text/html,hi',
    'ftp://example.com',
    'https://user:pass@example.com',
    'not a url'
  ])('非法网站链接 %s 提示格式不正确', (url) => {
    expect(validateSaveForm(input({ url })).url).toBe(SAVE_FIELD_ERRORS.urlInvalid)
  })

  it('网站链接按长度上限区分超长与格式错误', () => {
    const prefix = 'https://example.com/'
    const exact = `${prefix}${'a'.repeat(SAVE_LIMITS.urlMaxLength - prefix.length)}`
    expect(exact).toHaveLength(SAVE_LIMITS.urlMaxLength)
    expect(validateSaveForm(input({ url: exact }))).toEqual({})
    expect(validateSaveForm(input({ url: `${exact}a` })).url).toBe(SAVE_FIELD_ERRORS.urlTooLong)
  })

  it('标签数量上限为 20 个', () => {
    const tags = (count: number) => Array.from({ length: count }, (_, index) => `标签${index}`)
    expect(validateSaveForm(input({ tagNames: tags(SAVE_LIMITS.tagMaxCount) }))).toEqual({})
    expect(validateSaveForm(input({ tagNames: tags(SAVE_LIMITS.tagMaxCount + 1) })).tags).toBe(
      SAVE_FIELD_ERRORS.tagsTooMany
    )
  })

  it('单个标签长度上限为 32 个字符', () => {
    expect(validateSaveForm(input({ tagNames: ['标'.repeat(SAVE_LIMITS.tagMaxLength)] }))).toEqual(
      {}
    )
    expect(
      validateSaveForm(input({ tagNames: ['标'.repeat(SAVE_LIMITS.tagMaxLength + 1)] })).tags
    ).toBe(SAVE_FIELD_ERRORS.tagTooLong)
  })

  it('多个字段同时不合法时全部返回', () => {
    const errors = validateSaveForm(input({ name: '', username: '', url: 'javascript:alert(1)' }))
    expect(errors).toEqual({
      name: SAVE_FIELD_ERRORS.nameRequired,
      username: SAVE_FIELD_ERRORS.usernameRequired,
      url: SAVE_FIELD_ERRORS.urlInvalid
    })
  })

  it('通过校验的输入都能通过主进程 schema', () => {
    const samples: SaveFormInput[] = [
      input(),
      input({ password: '' }),
      input({ url: '' }),
      input({ url: 'example.com' }),
      input({ name: ` ${'名'.repeat(SAVE_LIMITS.nameMaxLength)} ` }),
      input({ username: 'a'.repeat(SAVE_LIMITS.usernameMaxLength) }),
      input({ tagNames: Array.from({ length: SAVE_LIMITS.tagMaxCount }, () => '工作') })
    ]
    for (const sample of samples) {
      expect(validateSaveForm(sample)).toEqual({})
      const parsed = saveCredentialPayloadSchema.safeParse({ ...sample, type: 'website' })
      expect(parsed.success, JSON.stringify(sample.name)).toBe(true)
    }
  })

  it('未通过校验的输入都不能通过主进程 schema', () => {
    const samples: SaveFormInput[] = [
      input({ name: '' }),
      input({ name: '名'.repeat(SAVE_LIMITS.nameMaxLength + 1) }),
      input({ username: '' }),
      input({ username: 'a'.repeat(SAVE_LIMITS.usernameMaxLength + 1) }),
      input({ password: '0'.repeat(SAVE_LIMITS.passwordMaxLength + 1) }),
      input({ url: 'javascript:alert(1)' }),
      input({ url: 'https://user:pass@example.com' }),
      input({ url: `https://example.com/${'a'.repeat(SAVE_LIMITS.urlMaxLength)}` }),
      input({ tagNames: Array.from({ length: SAVE_LIMITS.tagMaxCount + 1 }, () => '工作') }),
      input({ tagNames: ['标'.repeat(SAVE_LIMITS.tagMaxLength + 1)] })
    ]
    for (const sample of samples) {
      expect(Object.keys(validateSaveForm(sample)).length).toBeGreaterThan(0)
      const parsed = saveCredentialPayloadSchema.safeParse({ ...sample, type: 'website' })
      expect(parsed.success).toBe(false)
    }
  })
})
