import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { BRIDGE_ALLOWED_ORIGINS, BRIDGE_MANIFEST_NAME } from '@shared/constants'
import { VaultError } from './errors'

const execFileAsync = promisify(execFile)

/** Chrome 与 Edge 的 NativeMessagingHosts 注册表根。 */
export const NATIVE_MESSAGING_REGISTRY_KEYS = [
  `HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${BRIDGE_MANIFEST_NAME}`,
  `HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts\\${BRIDGE_MANIFEST_NAME}`
] as const

/**
 * Chrome 把 allowed_origins 当 match pattern 解析，必须带路径段，
 * 因此正式写法是 `chrome-extension://<扩展 ID>/*`；裸 ID 会被 Chrome 判为 "Empty path"。
 */
const ALLOWED_ORIGIN_PATTERN = /^(?:chrome-extension|edge-extension):\/\/([a-p]{32})\/\*$/

export interface NativeMessagingManifest {
  name: string
  description: string
  path: string
  type: 'stdio'
  allowed_origins: string[]
}

export interface NativeManifestOptions {
  /** manifest 文件的绝对路径。 */
  manifestPath: string
  /** host 可执行文件的绝对路径。 */
  hostPath: string
  allowedOrigins?: readonly string[]
  description?: string
}

export interface NativeManifestDeps {
  run?: (file: string, args: string[]) => Promise<void>
  platform?: NodeJS.Platform
}

/** 只接受正式扩展 ID 的 match pattern，拒绝通配符、空值与非法格式。 */
export function validateAllowedOrigins(origins: readonly string[]): void {
  for (const origin of origins) {
    if (!ALLOWED_ORIGIN_PATTERN.test(origin)) throw new VaultError('E_INVALID_INPUT')
  }
}

export function buildNativeManifest(options: NativeManifestOptions): NativeMessagingManifest {
  const allowedOrigins = options.allowedOrigins ?? BRIDGE_ALLOWED_ORIGINS
  validateAllowedOrigins(allowedOrigins)

  return {
    name: BRIDGE_MANIFEST_NAME,
    description: options.description ?? '钥匣 · KeyNest 本地凭据桥接',
    path: options.hostPath,
    type: 'stdio',
    allowed_origins: [...allowedOrigins]
  }
}

export function manifestFilePath(directory: string): string {
  return join(directory, `${BRIDGE_MANIFEST_NAME}.json`)
}

/** 写入 manifest 文件；返回其绝对路径。 */
export async function writeNativeManifest(options: NativeManifestOptions): Promise<string> {
  const manifest = buildNativeManifest(options)
  await fs.mkdir(dirname(options.manifestPath), { recursive: true })
  await fs.writeFile(options.manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  return options.manifestPath
}

function createRunner(deps: NativeManifestDeps): (file: string, args: string[]) => Promise<void> {
  return deps.run ?? ((file, args) => execFileAsync(file, args).then(() => undefined))
}

/** 注册 Chrome 与 Edge 的 NativeMessagingHosts 注册表项。 */
export async function registerNativeManifest(
  manifestPath: string,
  deps: NativeManifestDeps = {}
): Promise<void> {
  if ((deps.platform ?? process.platform) !== 'win32') return

  const run = createRunner(deps)
  for (const key of NATIVE_MESSAGING_REGISTRY_KEYS) {
    await run('reg', ['add', key, '/ve', '/t', 'REG_SZ', '/d', manifestPath, '/f'])
  }
}

/** 卸载时只删除注册表项，不删除 vault、设置或备份。 */
export async function unregisterNativeManifest(deps: NativeManifestDeps = {}): Promise<void> {
  if ((deps.platform ?? process.platform) !== 'win32') return

  const run = createRunner(deps)
  for (const key of NATIVE_MESSAGING_REGISTRY_KEYS) {
    await run('reg', ['delete', key, '/f']).catch(() => undefined)
  }
}

export interface NativeManifestRegistration {
  chrome: boolean
  edge: boolean
}

export interface RegistrationQueryDeps {
  run?: (file: string, args: string[]) => Promise<unknown>
  platform?: NodeJS.Platform
}

/**
 * 读取 Chrome 与 Edge 的 Native Messaging host 注册状态。
 *
 * 查询失败按未注册处理：manifest 文件可能存在，但注册表项可能缺失或指向旧安装位置。
 */
export async function readNativeManifestRegistration(
  deps: RegistrationQueryDeps = {}
): Promise<NativeManifestRegistration> {
  if ((deps.platform ?? process.platform) !== 'win32') {
    return { chrome: false, edge: false }
  }

  const run =
    deps.run ?? ((file: string, args: string[]) => execFileAsync(file, args, { timeout: 3_000 }))
  const check = async (key: string): Promise<boolean> => {
    try {
      await run('reg', ['query', key, '/ve'])
      return true
    } catch {
      return false
    }
  }

  const [chrome, edge] = await Promise.all(NATIVE_MESSAGING_REGISTRY_KEYS.map(check))
  return { chrome, edge }
}
