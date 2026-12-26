/**
 * payload schemaVersion 4 → 5：移除分类，只保留标签。
 *
 * 纯函数，不依赖 Node/Electron；幂等：重复执行结果相同。
 * 旧密码库里的 `categories` 与凭据上的 `categoryId` 直接丢弃，不转成标签。
 */

function stripCredentialCategory(credential: unknown): unknown {
  if (typeof credential !== 'object' || credential === null) return credential
  const record = credential as Record<string, unknown>
  const next = { ...record }
  delete next.categoryId
  return next
}

/** 迁移只删字段，不做严格校验；结构非法交由目标版本 schema 判定。 */
export function migrateV4ToV5(payload: unknown): unknown {
  if (typeof payload !== 'object' || payload === null) return payload

  const record = payload as Record<string, unknown>
  const next: Record<string, unknown> = { ...record, schemaVersion: 5 }
  delete next.categories

  if (Array.isArray(record.credentials)) {
    next.credentials = record.credentials.map(stripCredentialCategory)
  }
  if (Array.isArray(record.trash)) {
    next.trash = record.trash.map((entry) => {
      if (typeof entry !== 'object' || entry === null) return entry
      const trashRecord = entry as Record<string, unknown>
      return { ...trashRecord, credential: stripCredentialCategory(trashRecord.credential) }
    })
  }

  return next
}
