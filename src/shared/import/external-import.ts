/**
 * 第三方明文导入：把 Chrome/Edge/Firefox 导出的 CSV 规范化为凭据行。
 *
 * 只做解析与规范化，不读文件、不写盘、不联网。文件读取与上限校验由主进程负责，
 * 规范化后的行交给现有 merge 流程处理冲突与落盘。
 */
import { EXTERNAL_IMPORT_MAX_BYTES, EXTERNAL_IMPORT_MAX_ROWS } from '../constants'
import type { ErrorCode } from '../error-codes'
import { normalizeTaxonomyName } from '../taxonomy'
import { VAULT_SCHEMA_VERSION } from '../types/vault'
import type { Category, Credential, CredentialItem, VaultPayload } from '../types/vault'
import { parseCsv } from './csv'

/** 导入文件名称缺失且网址也无法推导时使用的固定名称。 */
export const EXTERNAL_IMPORT_FALLBACK_NAME = '未命名凭据'

export interface ExternalImportLimits {
  maxBytes: number
  maxRows: number
}

export interface ExternalImportFailure {
  /** 原始文件中的行号，从 1 开始且包含表头行。 */
  line: number
  reason: ErrorCode
}

export interface ExternalImportRow {
  name: string
  url: string
  username: string
  password: string
  notes: string
  folder: string | null
}

export interface ExternalImportSuccess {
  status: 'ok'
  code: null
  rows: ExternalImportRow[]
  failures: ExternalImportFailure[]
}

export interface ExternalImportFailureOutcome {
  status: 'error'
  code: ErrorCode
  rows: ExternalImportRow[]
  failures: ExternalImportFailure[]
}

export type ExternalImportOutcome = ExternalImportSuccess | ExternalImportFailureOutcome

/** 列名别名：Chrome/Edge 用 `name`/`note`，Firefox 没有名称列，1Password 用 `title`。 */
const COLUMN_ALIASES = {
  url: ['url'],
  username: ['username'],
  password: ['password'],
  name: ['name', 'title'],
  notes: ['note', 'notes'],
  folder: ['folder', 'collection']
} as const

function normalizeHeader(column: string): string {
  return column
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
}

function findColumn(header: readonly string[], aliases: readonly string[]): number {
  return header.findIndex((column) => aliases.includes(column))
}

function fieldAt(fields: readonly string[], index: number): string {
  return index >= 0 ? (fields[index] ?? '') : ''
}

function hostOf(url: string): string | null {
  try {
    const host = new URL(url).hostname
    return host === '' ? null : host
  } catch {
    return null
  }
}

function resolveName(raw: string, url: string): string {
  if (raw !== '') return raw
  return hostOf(url) ?? EXTERNAL_IMPORT_FALLBACK_NAME
}

function resolveFolder(raw: string): string | null {
  const trimmed = raw.trim()
  return trimmed === '' ? null : trimmed
}

function failed(
  code: ErrorCode,
  rows: ExternalImportRow[] = [],
  failures: ExternalImportFailure[] = []
): ExternalImportFailureOutcome {
  return { status: 'error', code, rows, failures }
}

function succeeded(
  rows: ExternalImportRow[],
  failures: ExternalImportFailure[]
): ExternalImportSuccess {
  return { status: 'ok', code: null, rows, failures }
}

/**
 * 解析第三方 CSV。
 *
 * 表头缺 `url`/`username`/`password` 任一时整体判定为不支持的格式；
 * 单行失败（引号损坏、字段数不符、必填字段全空）只记录行号与原因，不中止其余行。
 */
export function parseExternalImport(input: {
  text: string
  /** 文件字节长度，用于大小上限校验。 */
  byteLength: number
  limits?: Partial<ExternalImportLimits>
}): ExternalImportOutcome {
  const limits: ExternalImportLimits = {
    maxBytes: EXTERNAL_IMPORT_MAX_BYTES,
    maxRows: EXTERNAL_IMPORT_MAX_ROWS,
    ...input.limits
  }

  if (input.byteLength > limits.maxBytes) return failed('E_IMPORT_FILE_TOO_LARGE')

  const parsed = parseCsv(input.text)
  if (parsed.length === 0) return failed('E_IMPORT_EMPTY')

  const header = parsed[0]
  if (header.status !== 'row') return failed('E_IMPORT_UNSUPPORTED_FORMAT')

  const columns = header.fields.map(normalizeHeader)
  const urlIndex = findColumn(columns, COLUMN_ALIASES.url)
  const usernameIndex = findColumn(columns, COLUMN_ALIASES.username)
  const passwordIndex = findColumn(columns, COLUMN_ALIASES.password)
  if (urlIndex < 0 || usernameIndex < 0 || passwordIndex < 0) {
    return failed('E_IMPORT_UNSUPPORTED_FORMAT')
  }

  const nameIndex = findColumn(columns, COLUMN_ALIASES.name)
  const notesIndex = findColumn(columns, COLUMN_ALIASES.notes)
  const folderIndex = findColumn(columns, COLUMN_ALIASES.folder)

  const dataRows = parsed.slice(1)
  if (dataRows.length === 0) return failed('E_IMPORT_EMPTY')
  if (dataRows.length > limits.maxRows) return failed('E_IMPORT_TOO_MANY_ROWS')

  const rows: ExternalImportRow[] = []
  const failures: ExternalImportFailure[] = []

  for (const entry of dataRows) {
    if (entry.status === 'error') {
      failures.push({ line: entry.line, reason: entry.reason })
      continue
    }
    if (entry.fields.length !== columns.length) {
      failures.push({ line: entry.line, reason: 'E_IMPORT_ROW_FIELDS' })
      continue
    }

    const url = fieldAt(entry.fields, urlIndex)
    const username = fieldAt(entry.fields, usernameIndex)
    const password = fieldAt(entry.fields, passwordIndex)
    if (url === '' && username === '' && password === '') {
      failures.push({ line: entry.line, reason: 'E_IMPORT_ROW_MISSING' })
      continue
    }

    rows.push({
      name: resolveName(fieldAt(entry.fields, nameIndex), url),
      url,
      username,
      password,
      notes: fieldAt(entry.fields, notesIndex),
      folder: resolveFolder(fieldAt(entry.fields, folderIndex))
    })
  }

  if (rows.length === 0) return failed('E_IMPORT_EMPTY', rows, failures)

  return succeeded(rows, failures)
}

/**
 * 把解析出的行转换为可交给 `mergePayload` 的 payload。
 *
 * 文件夹按规范化名称去重后映射为分类；凭据类型一律 `website`；
 * 账号项名称留空，沿用应用内新建账号项时的约定。
 */
export function buildExternalImportPayload(
  rows: readonly ExternalImportRow[],
  options: { newId: () => string; now: string; vaultName: string }
): VaultPayload {
  const categories: Category[] = []
  const categoryIdByKey = new Map<string, string>()

  for (const row of rows) {
    if (row.folder === null) continue
    const key = normalizeTaxonomyName(row.folder)
    if (categoryIdByKey.has(key)) continue
    const id = options.newId()
    categoryIdByKey.set(key, id)
    categories.push({ id, name: row.folder, builtin: false, order: categories.length })
  }

  const credentials: Credential[] = rows.map((row) => {
    const categoryKey = row.folder === null ? null : normalizeTaxonomyName(row.folder)
    const item: CredentialItem = {
      id: options.newId(),
      name: '',
      username: row.username,
      password: row.password,
      notes: '',
      isDefault: true,
      createdAt: options.now,
      updatedAt: options.now,
      passwordHistory: []
    }
    return {
      id: options.newId(),
      name: row.name,
      type: 'website',
      url: row.url,
      typeFields: {},
      imageId: null,
      categoryId: categoryKey === null ? null : (categoryIdByKey.get(categoryKey) ?? null),
      tagIds: [],
      notes: row.notes,
      favorite: false,
      pinned: false,
      items: [item],
      createdAt: options.now,
      updatedAt: options.now,
      lastUsedAt: null
    }
  })

  return {
    schemaVersion: VAULT_SCHEMA_VERSION,
    vault: {
      id: '',
      name: options.vaultName,
      createdAt: options.now,
      updatedAt: options.now,
      revision: 0,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    categories,
    tags: [],
    images: {},
    credentials,
    trash: []
  }
}
