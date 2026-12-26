/**
 * payload schemaVersion 3 → 4：为 payload 补齐 `trash: []`。
 *
 * 纯函数，不依赖 Node/Electron；幂等：已有 `trash` 数组的 payload 原样保留。
 */

/** 迁移只补字段，不做严格校验；结构非法交由目标版本 schema 判定。 */
export function migrateV3ToV4(payload: unknown): unknown {
  if (typeof payload !== 'object' || payload === null) return payload

  const record = payload as Record<string, unknown>
  return {
    ...record,
    schemaVersion: 4,
    trash: Array.isArray(record.trash) ? record.trash : []
  }
}
