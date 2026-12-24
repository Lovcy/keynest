export const ERROR_CODES = [
  'E_BAD_PASSWORD_OR_CORRUPT',
  'E_FILE_NOT_FOUND',
  'E_FILE_CORRUPT',
  'E_UNSUPPORTED_VERSION',
  'E_FILE_MODIFIED',
  'E_FILE_LOCKED',
  'E_SAVE_FAILED',
  'E_LOCKED',
  'E_INVALID_INPUT',
  'E_INVALID_PAYLOAD',
  'E_INVALID_URL',
  'E_IMAGE_UNSUPPORTED',
  'E_IMAGE_TOO_LARGE',
  'E_EXPORT_FAILED',
  'E_IMPORT_FAILED',
  'E_IMPORT_SAME_VAULT',
  'E_CLIPBOARD_FAILED',
  'E_OPEN_URL_FAILED',
  'E_DIALOG_CANCELLED',
  'E_INTERNAL'
] as const

export type ErrorCode = (typeof ERROR_CODES)[number]

/** 面向用户的固定文案；不得包含密码、备注、完整凭据等敏感内容。 */
export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  E_BAD_PASSWORD_OR_CORRUPT: '密码错误或文件已损坏',
  E_FILE_NOT_FOUND: '找不到密码库文件',
  E_FILE_CORRUPT: '文件已损坏或不是有效的密码库',
  E_UNSUPPORTED_VERSION: '该文件由更高版本创建，请升级应用',
  E_FILE_MODIFIED: '密码库文件已被其他程序修改',
  E_FILE_LOCKED: '密码库正被其他程序使用，请关闭后重试',
  E_SAVE_FAILED: '保存失败，请重试',
  E_LOCKED: '密码库已锁定，请先解锁',
  E_INVALID_INPUT: '输入内容不符合要求',
  E_INVALID_PAYLOAD: '数据校验失败',
  E_INVALID_URL: '网站地址格式不正确',
  E_IMAGE_UNSUPPORTED: '不支持的图片格式',
  E_IMAGE_TOO_LARGE: '图片过大',
  E_EXPORT_FAILED: '导出失败',
  E_IMPORT_FAILED: '导入失败，当前密码库未改变',
  E_IMPORT_SAME_VAULT: '这是当前密码库自身的备份，建议使用覆盖',
  E_CLIPBOARD_FAILED: '无法访问系统剪贴板',
  E_OPEN_URL_FAILED: '无法打开网站，请检查系统默认浏览器',
  E_DIALOG_CANCELLED: '已取消',
  E_INTERNAL: '发生未知错误'
}
