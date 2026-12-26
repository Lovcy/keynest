/**
 * payload schemaVersion 2 → 3：为每个账号项补齐 `passwordHistory: []`。
 *
 * 纯函数，不依赖 Node/Electron；幂等：已有 `passwordHistory` 的账号项原样保留。
 */

/** 迁移只补字段，不做严格校验；结构非法交由目标版本 schema 判定。 */
export function migrateV2ToV3(payload: unknown): unknown {
  if (typeof payload !== 'object' || payload === null) return payload

  const credentials = (payload as { credentials?: unknown }).credentials
  if (!Array.isArray(credentials)) return payload

  const nextCredentials = credentials.map((credential) => {
    if (typeof credential !== 'object' || credential === null) return credential
    const items = (credential as { items?: unknown }).items
    if (!Array.isArray(items)) return credential

    return {
      ...(credential as Record<string, unknown>),
      items: items.map((item) => {
        if (typeof item !== 'object' || item === null) return item
        const record = item as Record<string, unknown>
        return record.passwordHistory === undefined ? { ...record, passwordHistory: [] } : record
      })
    }
  })

  return {
    ...(payload as Record<string, unknown>),
    schemaVersion: 3,
    credentials: nextCredentials
  }
}
