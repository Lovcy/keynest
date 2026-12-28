/**
 * 第三方明文导入：把各密码管理器导出的 CSV 规范化为凭据行。
 *
 * 只做解析与规范化，不读文件、不写盘、不联网。文件读取与上限校验由主进程负责，
 * 规范化后的行交给现有 merge 流程处理冲突与落盘。
 *
 * 来源差异全部落在 `source-rules.ts` 的规则表里，本文件只负责「取表 → 查列 → 取值」。
 */
import { EXTERNAL_IMPORT_MAX_BYTES, EXTERNAL_IMPORT_MAX_ROWS } from '../constants'
import type { ErrorCode } from '../error-codes'
import { VAULT_SCHEMA_VERSION } from '../types/vault'
import type { Credential, CredentialItem, ImageAsset, Tag, VaultPayload } from '../types/vault'
import { parseCsv } from './csv'
import {
  identifyImportSource,
  importSourceRule,
  normalizeImportHeader,
  parseFavoriteFlag,
  type ImportSource
} from './source-rules'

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
  /** 原始文件中的行号，从 1 开始且包含表头行。 */
  line: number
  name: string
  url: string
  username: string
  password: string
  notes: string
  /** 该行映射出的标签名；无标签时为空数组。 */
  groups: string[]
  /** 收藏列解析结果。 */
  favorite: boolean
  /** 图标列原文（图片文件名，与 CSV 同目录）；没有图标时为空字符串。 */
  icon: string
}

export interface ExternalImportSuccess {
  status: 'ok'
  code: null
  rows: ExternalImportRow[]
  failures: ExternalImportFailure[]
  /** 实际生效的来源。 */
  source: ImportSource
  /** 用户显式指定的来源与自动识别结果不同。 */
  sourceOverridden: boolean
}

export interface ExternalImportFailureOutcome {
  status: 'error'
  code: ErrorCode
  rows: ExternalImportRow[]
  failures: ExternalImportFailure[]
}

export type ExternalImportOutcome = ExternalImportSuccess | ExternalImportFailureOutcome

function findColumn(header: readonly string[], aliases: readonly string[] | undefined): number {
  if (!aliases || aliases.length === 0) return -1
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

function failed(
  code: ErrorCode,
  rows: ExternalImportRow[] = [],
  failures: ExternalImportFailure[] = []
): ExternalImportFailureOutcome {
  return { status: 'error', code, rows, failures }
}

/**
 * 解析第三方 CSV。
 *
 * 表头缺该来源必填列任一时整体判定为不支持的格式；
 * 单行失败（引号损坏、字段数不符、必填字段全空）只记录行号与原因，不中止其余行。
 *
 * `source` 缺省时按表头自动识别；识别失败或存在歧义时返回不支持的格式。
 */
export function parseExternalImport(input: {
  text: string
  /** 文件字节长度，用于大小上限校验。 */
  byteLength: number
  /** 用户显式指定的来源；缺省时按表头自动识别。 */
  source?: ImportSource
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

  const columns = header.fields.map(normalizeImportHeader)
  const identified = identifyImportSource(header.fields).source
  const resolved = input.source ?? identified
  if (resolved === null) return failed('E_IMPORT_UNSUPPORTED_FORMAT')

  const rule = importSourceRule(resolved)
  const missing = rule.requiredColumns.some((column) => !columns.includes(column))
  if (missing) return failed('E_IMPORT_UNSUPPORTED_FORMAT')

  const urlIndex = findColumn(columns, rule.columns.url)
  const usernameIndex = findColumn(columns, rule.columns.username)
  const passwordIndex = findColumn(columns, rule.columns.password)
  const nameIndex = findColumn(columns, rule.columns.name)
  const notesIndex = findColumn(columns, rule.columns.notes)
  const groupIndex = findColumn(columns, rule.columns.group)
  const favoriteIndex = findColumn(columns, rule.columns.favorite)
  const iconIndex = findColumn(columns, rule.columns.icon)

  const splitGroups = (raw: string): string[] => {
    const trimmed = raw.trim()
    if (trimmed === '') return []
    if (rule.groupSeparator !== ',') return [trimmed]
    return trimmed
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item !== '')
  }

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
      line: entry.line,
      name: resolveName(fieldAt(entry.fields, nameIndex), url),
      url,
      username,
      password,
      notes: fieldAt(entry.fields, notesIndex),
      groups: splitGroups(fieldAt(entry.fields, groupIndex)),
      favorite: parseFavoriteFlag(fieldAt(entry.fields, favoriteIndex)),
      icon: fieldAt(entry.fields, iconIndex).trim()
    })
  }

  if (rows.length === 0) return failed('E_IMPORT_EMPTY', rows, failures)

  return {
    status: 'ok',
    code: null,
    rows,
    failures,
    source: resolved,
    sourceOverridden: input.source !== undefined && input.source !== identified
  }
}

/**
 * 把解析出的行转换为可交给 `mergePayload` 的 payload。
 *
 * 标签按名称去重生成；凭据类型一律 `website`；账号项名称留空，沿用应用内新建账号项时的约定。
 *
 * `images` 由主进程读取图标文件后按**文件名**提供：共享层不读文件，只把文件名解析成
 * 已存在的图片资产。文件名在 `images` 中找不到时该凭据不带图标。
 */
export function buildExternalImportPayload(
  rows: readonly ExternalImportRow[],
  options: {
    newId: () => string
    now: string
    vaultName: string
    images?: Record<string, ImageAsset>
  }
): VaultPayload {
  const tags: Tag[] = []
  const tagIdByName = new Map<string, string>()

  const tagIdFor = (rawName: string): string | null => {
    const name = rawName.trim()
    if (name === '') return null
    const existing = tagIdByName.get(name)
    if (existing) return existing
    const id = options.newId()
    tagIdByName.set(name, id)
    tags.push({ id, name })
    return id
  }

  const images: Record<string, ImageAsset> = {}
  const credentials: Credential[] = rows.map((row) => {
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

    const tagIds = row.groups
      .map((name) => tagIdFor(name))
      .filter((id): id is string => id !== null)

    const iconAsset = row.icon === '' ? undefined : options.images?.[row.icon]
    if (iconAsset) images[iconAsset.id] = iconAsset

    return {
      id: options.newId(),
      name: row.name,
      type: 'website',
      url: row.url,
      typeFields: {},
      imageId: iconAsset?.id ?? null,
      tagIds,
      notes: row.notes,
      favorite: row.favorite,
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
    tags,
    images,
    credentials,
    trash: []
  }
}
