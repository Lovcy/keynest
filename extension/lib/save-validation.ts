/**
 * 保存表单提交前校验。
 *
 * 规则与主进程 `saveCredentialPayloadSchema` 保持一致，只返回固定中文提示，
 * 不回显用户输入，也不发送任何请求。
 */
import { TAXONOMY_NAME_MAX_LENGTH } from '@shared/taxonomy'
import { normalizeOptionalUrl } from '@shared/url'

export type SaveField = 'name' | 'username' | 'password' | 'url' | 'tags'

export const SAVE_FIELDS: readonly SaveField[] = ['name', 'username', 'password', 'url', 'tags']

export type SaveFormErrors = Partial<Record<SaveField, string>>

export interface SaveFormInput {
  name: string
  username: string
  password: string
  url: string
  tagNames: readonly string[]
}

export const SAVE_LIMITS = {
  nameMaxLength: 100,
  usernameMaxLength: 256,
  passwordMaxLength: 1024,
  urlMaxLength: 2048,
  tagMaxCount: 20,
  tagMaxLength: TAXONOMY_NAME_MAX_LENGTH
} as const

export const SAVE_FIELD_ERRORS = {
  nameRequired: '请填写名称',
  nameTooLong: `名称不能超过 ${SAVE_LIMITS.nameMaxLength} 个字符`,
  usernameRequired: '请填写用户名',
  usernameTooLong: `用户名不能超过 ${SAVE_LIMITS.usernameMaxLength} 个字符`,
  passwordTooLong: `密码不能超过 ${SAVE_LIMITS.passwordMaxLength} 个字符`,
  urlInvalid: '网站链接格式不正确，请输入 http:// 或 https:// 开头的有效网址',
  urlTooLong: `网站链接不能超过 ${SAVE_LIMITS.urlMaxLength} 个字符`,
  tagsTooMany: `标签最多填写 ${SAVE_LIMITS.tagMaxCount} 个`,
  tagTooLong: `单个标签不能超过 ${SAVE_LIMITS.tagMaxLength} 个字符`
} as const

export function validateSaveForm(values: SaveFormInput): SaveFormErrors {
  const errors: SaveFormErrors = {}

  const name = values.name.trim()
  if (name === '') errors.name = SAVE_FIELD_ERRORS.nameRequired
  else if (name.length > SAVE_LIMITS.nameMaxLength) errors.name = SAVE_FIELD_ERRORS.nameTooLong

  if (values.username === '') errors.username = SAVE_FIELD_ERRORS.usernameRequired
  else if (values.username.length > SAVE_LIMITS.usernameMaxLength) {
    errors.username = SAVE_FIELD_ERRORS.usernameTooLong
  }

  if (values.password.length > SAVE_LIMITS.passwordMaxLength) {
    errors.password = SAVE_FIELD_ERRORS.passwordTooLong
  }

  if (values.url.trim().length > SAVE_LIMITS.urlMaxLength) {
    errors.url = SAVE_FIELD_ERRORS.urlTooLong
  } else if (normalizeOptionalUrl(values.url) === null) {
    errors.url = SAVE_FIELD_ERRORS.urlInvalid
  }

  if (values.tagNames.length > SAVE_LIMITS.tagMaxCount) {
    errors.tags = SAVE_FIELD_ERRORS.tagsTooMany
  } else if (values.tagNames.some((tag) => tag.length > SAVE_LIMITS.tagMaxLength)) {
    errors.tags = SAVE_FIELD_ERRORS.tagTooLong
  }

  return errors
}
