import { execFileSync } from 'node:child_process'

/**
 * E2E 期间对 Native Messaging 注册表的备份与恢复。
 *
 * 扩展 E2E 必须让真实浏览器通过注册表找到 host，因此绕不开真实用户注册表。
 * 但 E2E 写入的 manifest 指向临时用户目录，用例结束会把该目录删掉；
 * 一旦进程异常退出（用例失败、被 Ctrl+C、CI 超时），注册表就会永久指向一个
 * 不存在的文件，开发机上的浏览器扩展会持续报
 * "Specified native messaging host not found"。
 *
 * 因此每个 worker 启动时先快照、结束时无条件恢复：
 * 原来注册过就写回原值，原来没注册就删除该键。
 */

const HOST_NAME = 'com.keynest.app.bridge'

/** Chrome 与 Edge 的 NativeMessagingHosts 注册表根。 */
export const HOST_REGISTRY_KEYS: readonly string[] = [
  `HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${HOST_NAME}`,
  `HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts\\${HOST_NAME}`
]

/** E2E 临时用户目录前缀；出现在注册表值里说明上一次运行异常退出。 */
const E2E_MANIFEST_DIR_MARKER = 'keynest-ext-e2e-'

export interface HostRegistryEntry {
  readonly key: string
  /** 快照时的值；null 表示当时没有注册。 */
  readonly value: string | null
}

export interface HostRegistrySnapshot {
  readonly entries: readonly HostRegistryEntry[]
}

export interface HostRegistryAccess {
  /** 读取键的默认值；键不存在时返回 null。 */
  read: (key: string) => string | null
  write: (key: string, value: string) => void
  remove: (key: string) => void
}

/**
 * 判断注册表值是否来自上一次异常退出的 E2E 运行。

 * 这种值指向的 manifest 已被删除，恢复它没有意义，按「未注册」处理。
 */
export function isStaleE2eManifestPath(value: string): boolean {
  return value.includes(E2E_MANIFEST_DIR_MARKER)
}

/**
 * 从 `reg query <key> /ve` 的输出中取出默认值。
 *
 * 输出形如：
 *   HKEY_CURRENT_USER\...\com.keynest.app.bridge
 *       (默认)    REG_SZ    C:\path\to\com.keynest.app.bridge.json
 *
 * 值类型名 `REG_SZ` 不随系统语言变化，因此按它定位；键不存在时 reg 返回非零，
 * 由调用方按 null 处理。
 */
export function parseRegQueryValue(output: string): string | null {
  const match = /REG_SZ[ \t]+(.+?)[ \t]*$/m.exec(output)
  return match === null ? null : match[1]
}

/**
 * 快照注册表。
 * 来自异常退出的 E2E 值会被归一为 null，避免把坏值当成「用户原有配置」恢复回去。
 */
export function captureHostRegistry(
  keys: readonly string[],
  access: HostRegistryAccess
): HostRegistrySnapshot {
  return {
    entries: keys.map((key) => {
      const raw = access.read(key)
      const value = raw !== null && isStaleE2eManifestPath(raw) ? null : raw
      return { key, value }
    })
  }
}

/**
 * 恢复快照。
 * 单个键恢复失败只跳过该键：测试收尾阶段抛错会掩盖用例本身的失败原因，
 * 而真实注册表最多停留在本次 E2E 写入的值上。
 */
export function restoreHostRegistry(
  snapshot: HostRegistrySnapshot,
  access: HostRegistryAccess
): void {
  for (const entry of snapshot.entries) {
    try {
      if (entry.value === null) {
        access.remove(entry.key)
      } else {
        access.write(entry.key, entry.value)
      }
    } catch {
      // 见上：收尾失败不应改变用例结果。
    }
  }
}

/** 默认实现：直接调用系统 `reg`。 */
export function createHostRegistryAccess(): HostRegistryAccess {
  return {
    read: (key) => {
      try {
        const output = execFileSync('reg', ['query', key, '/ve'], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore']
        })
        return parseRegQueryValue(output)
      } catch {
        return null
      }
    },
    write: (key, value) => {
      execFileSync('reg', ['add', key, '/ve', '/t', 'REG_SZ', '/d', value, '/f'], {
        stdio: 'ignore'
      })
    },
    remove: (key) => {
      execFileSync('reg', ['delete', key, '/f'], { stdio: 'ignore' })
    }
  }
}

/** 删除 Chrome 与 Edge 的 Native Messaging 注册表项。 */
export function removeHostManifest(): void {
  const access = createHostRegistryAccess()
  for (const key of HOST_REGISTRY_KEYS) {
    try {
      access.remove(key)
    } catch {
      // 键不存在时忽略。
    }
  }
}

/** 注册表项是否存在。 */
export function hostManifestExists(key: string): boolean {
  return createHostRegistryAccess().read(key) !== null
}
