type CanonicalValue =
  null | boolean | number | string | CanonicalValue[] | { [key: string]: CanonicalValue }

/**
 * 稳定 JSON 序列化：递归按键名排序、无多余空白，用于加密 AAD 与 payload 字节。
 * 拒绝 undefined、函数、Symbol、非有限数与非普通对象，避免不同调用方产生不同字节。
 */
export function canonicalStringify(value: unknown): string {
  return serialize(value, '$')
}

function serialize(value: unknown, path: string): string {
  if (value === null) return 'null'

  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false'
    case 'string':
      return JSON.stringify(value)
    case 'number':
      if (!Number.isFinite(value)) {
        throw new TypeError(`canonicalStringify: non-finite number at ${path}`)
      }
      return JSON.stringify(value)
    case 'object':
      break
    default:
      throw new TypeError(`canonicalStringify: unsupported ${typeof value} at ${path}`)
  }

  if (Array.isArray(value)) {
    return `[${value.map((item, index) => serialize(item, `${path}[${index}]`)).join(',')}]`
  }

  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError(`canonicalStringify: non-plain object at ${path}`)
  }

  const record = value as Record<string, unknown>
  const parts = Object.keys(record)
    .sort()
    .map((key) => {
      const child = record[key]
      if (child === undefined) {
        throw new TypeError(`canonicalStringify: undefined at ${path}.${key}`)
      }
      return `${JSON.stringify(key)}:${serialize(child, `${path}.${key}`)}`
    })

  return `{${parts.join(',')}}`
}

export type { CanonicalValue }
