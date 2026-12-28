import { createHash, randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { EXTERNAL_IMPORT_EXTENSION, EXTERNAL_IMPORT_MAX_BYTES } from '@shared/constants'
import { buildExternalImportPayload, parseExternalImport } from '@shared/import/external-import'
import type { ExternalImportRow } from '@shared/import/external-import'
import { buildImportTemplateCsv } from '@shared/import/source-rules'
import type { ImportSource } from '@shared/import/source-rules'
import { bytesToBase64, inspectImageBytes } from '@shared/images'
import { countImportStats } from '@shared/merge'
import type {
  DecryptImportResult,
  ExportVaultResult,
  ExternalImportFailureInfo,
  ExternalImportResult,
  ImportTemplateExportResult
} from '@shared/types/ipc'
import type { ImageAsset, VaultPayload } from '@shared/types/vault'
import { createVaultContainer } from './crypto'
import { decodeCsvText } from './csv-encoding'
import { VaultError } from './errors'
import { isVaultFilePath, isVaultPathGranted, normalizeVaultPath } from './paths'
import { assertPayloadIntegrity } from './payload-integrity'
import type { SessionService } from './session'
import { unlockVaultFile, writeFileAtomic } from './vault-file'

export interface ExportVaultOptions {
  session: SessionService
  payload: VaultPayload
  targetPath: string
  exportPassword: string
  passwordMode: 'master' | 'custom'
  appVersion: string
  /**
   * 判断目标路径是否命中已知密码库（清单、最近列表或上次打开的库）。
   * 命中时拒绝导出，避免多密码库场景下静默覆盖另一个库。
   */
  isKnownVaultPath?: (path: string) => boolean
}

/** Excel「图片放入单元格」写在单元格里的公式，例如 `=DISPIMG("ID_xxx",1)`。 */
const EMBEDDED_IMAGE_FORMULA = /^=\s*DISPIMG\s*\(/i

function pathKey(path: string): string {
  const normalized = resolve(normalizeVaultPath(path))
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized
}

function assertUnlocked(session: SessionService): void {
  if (session.getSession().status !== 'unlocked') throw new VaultError('E_LOCKED')
}

function assertGrantedVaultPath(path: string): void {
  if (!isVaultFilePath(path) || !isVaultPathGranted(path)) {
    throw new VaultError('E_INVALID_INPUT')
  }
}

export async function exportVaultFile(options: ExportVaultOptions): Promise<ExportVaultResult> {
  assertUnlocked(options.session)
  const currentPath = options.session.getSession().filePath
  if (!currentPath) throw new VaultError('E_LOCKED')

  assertGrantedVaultPath(options.targetPath)
  if (pathKey(currentPath) === pathKey(options.targetPath)) {
    throw new VaultError('E_INVALID_INPUT')
  }
  // 多密码库：导出目标不得命中任何已知库，否则会静默覆盖另一个库。
  if (options.isKnownVaultPath?.(options.targetPath) === true) {
    throw new VaultError('E_INVALID_INPUT')
  }
  if (options.payload.vault.id !== options.session.getVaultId()) {
    throw new VaultError('E_INVALID_PAYLOAD')
  }
  if (options.passwordMode === 'custom' && options.exportPassword.length < 8) {
    throw new VaultError('E_INVALID_INPUT')
  }

  if (options.passwordMode === 'master') {
    const verified = await unlockVaultFile(currentPath, options.exportPassword, undefined, {
      migrate: false
    })
    try {
      if (
        verified.header.vaultId !== options.session.getVaultId() ||
        !options.session.matchesDek(verified.dek)
      ) {
        throw new VaultError('E_BAD_PASSWORD_OR_CORRUPT')
      }
    } finally {
      verified.dek.fill(0)
    }
  }

  assertPayloadIntegrity(options.payload)

  // 回收站不随导出扩散：导出文件只含有效凭据。
  const exportPayload: VaultPayload = { ...options.payload, trash: [] }

  let created: Awaited<ReturnType<typeof createVaultContainer>>
  try {
    created = await createVaultContainer({
      payload: exportPayload,
      password: options.exportPassword,
      vaultId: exportPayload.vault.id,
      appVersion: options.appVersion
    })
  } catch {
    throw new VaultError('E_EXPORT_FAILED')
  }

  try {
    await writeFileAtomic(options.targetPath, created.bytes)
  } catch {
    throw new VaultError('E_EXPORT_FAILED')
  } finally {
    created.dek.fill(0)
  }

  return { exportedAt: new Date().toISOString() }
}

export async function decryptImportFile(options: {
  session: SessionService
  path: string
  password: string
}): Promise<DecryptImportResult> {
  assertUnlocked(options.session)
  assertGrantedVaultPath(options.path)

  const unlocked = await unlockVaultFile(options.path, options.password, undefined, {
    migrate: false
  })
  try {
    assertPayloadIntegrity(unlocked.payload)
    // 回收站不随导入进入当前密码库。
    const payload: VaultPayload = { ...unlocked.payload, trash: [] }
    return {
      payload,
      stats: countImportStats(payload)
    }
  } finally {
    unlocked.dek.fill(0)
  }
}

/**
 * 解析第三方明文 CSV。
 *
 * 只做读取与解析，不写盘、不修改当前密码库；解析结果随预览返回渲染进程。
 * 文件路径必须来自系统对话框授权，且扩展名为 `.csv`；其他扩展名（如 `.kdbx`、
 * `.1pux`）直接判为不支持的格式，不读取文件内容。
 */
export async function parseExternalImportFile(options: {
  session: SessionService
  path: string
  source?: ImportSource
}): Promise<ExternalImportResult> {
  assertUnlocked(options.session)

  const normalized = normalizeVaultPath(options.path)
  if (!isVaultPathGranted(normalized)) {
    throw new VaultError('E_INVALID_INPUT')
  }
  if (extname(normalized).toLowerCase() !== EXTERNAL_IMPORT_EXTENSION) {
    throw new VaultError('E_IMPORT_UNSUPPORTED_FORMAT')
  }

  let size: number
  try {
    const stats = await fs.stat(normalized)
    if (!stats.isFile()) throw new VaultError('E_IMPORT_READ_FAILED')
    size = stats.size
  } catch (error) {
    if (error instanceof VaultError) throw error
    throw new VaultError('E_IMPORT_READ_FAILED')
  }
  if (size > EXTERNAL_IMPORT_MAX_BYTES) throw new VaultError('E_IMPORT_FILE_TOO_LARGE')

  let bytes: Buffer
  try {
    bytes = await fs.readFile(normalized)
  } catch {
    throw new VaultError('E_IMPORT_READ_FAILED')
  }

  // Excel 在中文 Windows 上另存 CSV 会落成 GB18030 并丢掉 BOM，必须按字节自动识别编码，
  // 直接按 UTF-8 读会让表头变成乱码、整批被判为「不支持的格式」。
  const { text } = decodeCsvText(bytes)

  const outcome = parseExternalImport({
    text,
    byteLength: size,
    source: options.source
  })
  // 「没有可导入数据」不算硬错误：失败行清单要留给用户查看，由渲染进程显示固定文案。
  if (outcome.status === 'error' && outcome.code !== 'E_IMPORT_EMPTY') {
    throw new VaultError(outcome.code)
  }

  const now = new Date().toISOString()
  const { images, failures: imageFailures } = await loadImportIcons(normalized, outcome.rows, now)
  const payload = buildExternalImportPayload(outcome.rows, {
    newId: () => randomUUID(),
    now,
    vaultName: options.session.getSession().vaultName ?? '导入',
    images
  })

  return {
    payload,
    stats: countImportStats(payload),
    failures: outcome.failures,
    failedRows: outcome.failures.length,
    imageFailures,
    source: outcome.status === 'ok' ? outcome.source : null,
    sourceOverridden: outcome.status === 'ok' ? outcome.sourceOverridden : false
  }
}

/**
 * 读取「图标」列引用的图片文件。
 *
 * 只接受与 CSV 同目录的纯文件名：`a/b.png`、`../x.png`、绝对路径一律跳过，
 * 避免通过图标列读取 CSV 目录以外的文件。图标缺失或格式不支持时只跳过该图标，
 * 凭据本身仍会导入，并把行号记入 `imageFailures`。
 *
 * 返回值按**文件名**索引，供 `buildExternalImportPayload` 解析；同一文件名只读一次。
 */
async function loadImportIcons(
  csvPath: string,
  rows: readonly ExternalImportRow[],
  now: string
): Promise<{ images: Record<string, ImageAsset>; failures: ExternalImportFailureInfo[] }> {
  const images: Record<string, ImageAsset> = {}
  const failures: ExternalImportFailureInfo[] = []
  const directory = dirname(csvPath)
  const resolved = new Map<string, ImageAsset | null>()

  for (const row of rows) {
    const fileName = row.icon
    if (fileName === '') continue

    // Excel「图片放入单元格」在 CSV 里只留下一个 `=DISPIMG("ID_...",1)` 公式，
    // 图片二进制保存在 xlsx 内部、随 CSV 导出即丢失，无法按文件名读取。
    if (EMBEDDED_IMAGE_FORMULA.test(fileName)) {
      failures.push({ line: row.line, reason: 'E_IMPORT_ICON_EMBEDDED' })
      continue
    }

    if (!resolved.has(fileName)) {
      resolved.set(fileName, await readIconAsset(directory, fileName, now))
    }
    const asset = resolved.get(fileName)
    if (!asset) {
      failures.push({ line: row.line, reason: 'E_IMPORT_ICON_SKIPPED' })
      continue
    }
    images[fileName] = asset
  }

  return { images, failures }
}

/** 读取单个图标文件并校验；任何一步失败都返回 `null`（不抛错，避免整批导入中断）。 */
async function readIconAsset(
  directory: string,
  fileName: string,
  now: string
): Promise<ImageAsset | null> {
  // 只允许纯文件名：拒绝任何路径分隔符、`.` 与 `..`。
  if (fileName === '.' || fileName === '..') return null
  if (fileName !== basename(fileName)) return null
  if (/[/\\]/.test(fileName)) return null

  const target = join(directory, fileName)
  let bytes: Buffer
  try {
    const stats = await fs.stat(target)
    if (!stats.isFile()) return null
    bytes = await fs.readFile(target)
  } catch {
    return null
  }

  const inspection = inspectImageBytes(bytes)
  if (!inspection.ok) return null

  const digest = createHash('sha256').update(bytes).digest('hex')
  return {
    id: digest,
    mime: inspection.mime,
    size: inspection.size,
    sha256: digest,
    data: bytesToBase64(bytes),
    createdAt: now
  }
}

/**
 * 写出空白 CSV 导入模板。
 *
 * 目标路径由系统保存对话框提供，不接受渲染进程传入的路径。
 */
export async function exportImportTemplateFile(options: {
  targetPath: string
}): Promise<ImportTemplateExportResult> {
  const normalized = normalizeVaultPath(options.targetPath)
  if (extname(normalized).toLowerCase() !== EXTERNAL_IMPORT_EXTENSION) {
    throw new VaultError('E_INVALID_INPUT')
  }

  const content = buildImportTemplateCsv()
  const temporary = `${normalized}.tmp-${randomUUID()}`
  try {
    await fs.writeFile(temporary, content, 'utf8')
    await fs.rename(temporary, normalized)
  } catch {
    await fs.rm(temporary, { force: true }).catch(() => undefined)
    throw new VaultError('E_EXPORT_FAILED')
  }

  return { path: normalized }
}
