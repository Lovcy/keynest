/**
 * 第三方 CSV 导入的来源规则表。
 *
 * 只做列名映射与来源识别的纯数据与纯函数：不读文件、不联网、不引入 Node API。
 * 新增来源只加表项，不改解析控制流。
 *
 * 列名清单据公开资料整理；核对真实导出样本后如不一致，只改本文件的常量。
 */

/** 受支持来源的取值集合；`chrome` 同时覆盖 Edge（列名一致）。 */
export const IMPORT_SOURCE_VALUES = [
  'chrome',
  'firefox',
  'bitwarden',
  'onepassword',
  'lastpass',
  'keepass',
  'keynest'
] as const

export type ImportSource = (typeof IMPORT_SOURCE_VALUES)[number]

export interface ImportSourceColumns {
  readonly name?: readonly string[]
  readonly url: readonly string[]
  readonly username: readonly string[]
  readonly password: readonly string[]
  readonly notes?: readonly string[]
  /** 分组或标签列：映射为标签。 */
  readonly group?: readonly string[]
  /** 收藏列：映射为 `favorite`。 */
  readonly favorite?: readonly string[]
  /** 图标列：填写图片文件名，与 CSV 放在同一目录。 */
  readonly icon?: readonly string[]
}

export interface ImportSourceRule {
  readonly source: ImportSource
  /** 界面上展示的来源名称。 */
  readonly label: string
  /** 全部存在才视为该来源的候选。 */
  readonly requiredColumns: readonly string[]
  /** 多个候选时用于消歧的区分性列。 */
  readonly signatureColumns: readonly string[]
  readonly columns: ImportSourceColumns
  /** 被丢弃字段的用户可见说明。 */
  readonly droppedFieldsNote: string
  /** 分组列的取值分隔符；缺省表示整列作为一个标签。 */
  readonly groupSeparator?: ','
}

export const IMPORT_SOURCE_RULES: readonly ImportSourceRule[] = [
  {
    source: 'chrome',
    label: 'Chrome / Edge',
    requiredColumns: ['url', 'username', 'password'],
    signatureColumns: ['name', 'note'],
    columns: {
      name: ['name'],
      url: ['url'],
      username: ['username'],
      password: ['password'],
      notes: ['note']
    },
    droppedFieldsNote: 'Chrome / Edge 导出不含标签与收藏字段。'
  },
  {
    source: 'firefox',
    label: 'Firefox',
    requiredColumns: ['url', 'username', 'password'],
    signatureColumns: ['httprealm', 'formactionorigin', 'guid', 'timelastused'],
    columns: {
      url: ['url'],
      username: ['username'],
      password: ['password']
    },
    droppedFieldsNote: 'Firefox 导出不含名称、标签与收藏字段，名称由网址推导。'
  },
  {
    source: 'bitwarden',
    label: 'Bitwarden',
    requiredColumns: ['login_uri', 'login_username', 'login_password'],
    signatureColumns: ['type', 'folder', 'favorite', 'reprompt', 'fields', 'login_totp'],
    columns: {
      name: ['name'],
      url: ['login_uri'],
      username: ['login_username'],
      password: ['login_password'],
      notes: ['notes'],
      group: ['folder'],
      favorite: ['favorite']
    },
    droppedFieldsNote: 'Bitwarden 的 card 与 identity 记录专用字段、TOTP 与自定义字段不会被导入。'
  },
  {
    source: 'onepassword',
    label: '1Password',
    requiredColumns: ['title', 'url', 'username', 'password'],
    signatureColumns: ['title', 'otfauth', 'tags', 'archive'],
    columns: {
      name: ['title'],
      url: ['url'],
      username: ['username'],
      password: ['password'],
      notes: ['notes'],
      group: ['tags']
    },
    droppedFieldsNote: '1Password 的 TOTP、自定义字段与归档标记不会被导入。'
  },
  {
    source: 'lastpass',
    label: 'LastPass',
    requiredColumns: ['url', 'username', 'password', 'extra', 'grouping'],
    signatureColumns: ['extra', 'grouping', 'fav'],
    columns: {
      name: ['name'],
      url: ['url'],
      username: ['username'],
      password: ['password'],
      notes: ['extra'],
      group: ['grouping'],
      favorite: ['fav']
    },
    droppedFieldsNote: 'LastPass 的 TOTP 不会被导入。'
  },
  {
    source: 'keepass',
    label: 'KeePass / KeePassXC',
    requiredColumns: ['account', 'login name', 'password', 'web site'],
    signatureColumns: ['account', 'login name', 'web site', 'comments', 'group'],
    columns: {
      name: ['account'],
      url: ['web site'],
      username: ['login name'],
      password: ['password'],
      notes: ['comments'],
      group: ['group']
    },
    droppedFieldsNote: 'KeePass 除名称、网址、用户名、密码、备注与分组外的字段都不会被导入。'
  },
  {
    source: 'keynest',
    label: '钥匣 CSV 模板',
    // 本应用导出的模板，列名固定；用户删除「网址」之外的列时仍可导入。
    requiredColumns: ['名称', '网址'],
    signatureColumns: ['用户名', '密码', '备注', '标签', '图标'],
    columns: {
      name: ['名称'],
      url: ['网址'],
      username: ['用户名'],
      password: ['密码'],
      notes: ['备注'],
      group: ['标签'],
      icon: ['图标']
    },
    droppedFieldsNote:
      '钥匣模板的「图标」列填写与 CSV 同目录的图片文件名；文件缺失或格式不支持的图标会被跳过。',
    groupSeparator: ','
  }
]

/** 钥匣 CSV 模板的表头；导出与导入识别共用同一份常量。 */
export const IMPORT_TEMPLATE_HEADERS = [
  '名称',
  '网址',
  '用户名',
  '密码',
  '备注',
  '标签',
  '图标'
] as const

/**
 * 生成空白 CSV 模板。
 *
 * 只有表头行，不带示例数据：带上示例行会让用户忘记删除而导入脏数据。
 * 前置 UTF-8 BOM 便于 Excel 正确识别中文列名；解析器会剥离 BOM。
 */
export function buildImportTemplateCsv(): string {
  return `\uFEFF${IMPORT_TEMPLATE_HEADERS.join(',')}\r\n`
}

/** 取来源规则；未知来源抛错（调用方应先用 zod 校验）。 */
export function importSourceRule(source: ImportSource): ImportSourceRule {
  const rule = IMPORT_SOURCE_RULES.find((entry) => entry.source === source)
  if (!rule) throw new Error(`unknown import source: ${source}`)
  return rule
}

/** 规范化列名：去 UTF-8 BOM、去首尾空白、转小写。 */
export function normalizeImportHeader(column: string): string {
  return column
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
}

export interface ImportSourceIdentification {
  /** 识别出的来源；无法判定或存在歧义时为 `null`。 */
  source: ImportSource | null
  /** 是否存在无法消歧的多个候选。 */
  ambiguous: boolean
}

/**
 * 按表头识别来源。
 *
 * 必填列全部存在的来源构成候选集；候选集唯一时直接返回；多于一个时按区分性列
 * 命中数取最大，仍并列则标记 `ambiguous`。表顺序不参与判定，避免隐式优先级。
 */
export function identifyImportSource(header: readonly string[]): ImportSourceIdentification {
  const normalized = header.map(normalizeImportHeader)
  const candidates = IMPORT_SOURCE_RULES.filter((rule) =>
    rule.requiredColumns.every((column) => normalized.includes(column))
  )

  if (candidates.length === 0) return { source: null, ambiguous: false }
  if (candidates.length === 1) return { source: candidates[0].source, ambiguous: false }

  let best: ImportSourceRule | null = null
  let bestScore = -1
  let tied = false
  for (const rule of candidates) {
    const score = rule.signatureColumns.filter((column) => normalized.includes(column)).length
    if (score > bestScore) {
      best = rule
      bestScore = score
      tied = false
    } else if (score === bestScore) {
      tied = true
    }
  }

  if (best === null || tied) return { source: null, ambiguous: true }
  return { source: best.source, ambiguous: false }
}

/**
 * 收藏列的真值判定：只接受 `1` 与 `true`（忽略大小写），其余按非收藏处理。
 */
export function parseFavoriteFlag(raw: string): boolean {
  const value = raw.trim().toLowerCase()
  return value === '1' || value === 'true'
}
