import { create } from 'zustand'
import { SAVE_DEBOUNCE_MS } from '@shared/constants'
import { planBrowserSave } from '@shared/browser-save'
import { normalizeDefaultItems } from '@shared/credentials'
import { ERROR_MESSAGES, type ErrorCode } from '@shared/error-codes'
import { vaultNameSchema } from '@shared/schemas/vault'
import { pruneUnusedImages } from '@shared/payload-integrity'
import {
  appendPasswordHistory,
  restorePasswordHistory,
  shouldRecordPasswordHistory
} from '@shared/password-history'
import {
  hasDuplicateTaxonomyName,
  isValidTaxonomyName,
  normalizeTaxonomyName,
  sanitizeTaxonomyName
} from '@shared/taxonomy'
import type { SaveCredentialPayload, SaveCredentialResult } from '@shared/types/bridge'
import type { Credential, ImageAsset, Tag, VaultPayload } from '@shared/types/vault'
import { TRASH_LIMIT } from '@shared/types/vault'

export type TaxonomyFailureReason = 'invalid' | 'duplicate' | 'not-found'

export type TaxonomyMutationResult =
  { ok: true; id: string } | { ok: false; reason: TaxonomyFailureReason }

export interface CredentialSaveOptions {
  imageAsset?: ImageAsset | null
  newTagNames?: string[]
}

export const VAULT_NAME_INVALID_MESSAGE = '密码库名称需为 1–64 个字符'

export type RenameVaultResult =
  { ok: true; name: string } | { ok: false; code: ErrorCode; message: string }

/** 浏览器保存的应用结果；`failed` 时具体错误码取 store 的 saveError。 */
export type BrowserSaveOutcome =
  | { status: 'saved'; result: SaveCredentialResult }
  | { status: 'duplicate' }
  | { status: 'locked' }
  | { status: 'failed' }

interface VaultState {
  payload: VaultPayload | null
  dirty: boolean
  lastSavedAt: string | null
  saveError: { code: ErrorCode; message: string } | null
  setPayload: (payload: VaultPayload | null) => void
  updatePayload: (updater: (payload: VaultPayload) => VaultPayload) => void
  addCredential: (credential: Credential, options?: CredentialSaveOptions) => boolean
  updateCredential: (credential: Credential, options?: CredentialSaveOptions) => boolean
  applyBrowserSave: (input: SaveCredentialPayload) => BrowserSaveOutcome
  restoreItemPassword: (credentialId: string, itemId: string, entryId: string) => boolean
  deleteCredential: (credentialId: string) => boolean
  restoreTrashEntry: (entryId: string) => boolean
  purgeTrashEntry: (entryId: string) => void
  emptyTrash: () => void
  toggleFavorite: (credentialId: string) => void
  togglePinned: (credentialId: string) => void
  markCredentialUsed: (credentialId: string) => void
  createTag: (name: string) => TaxonomyMutationResult
  renameTag: (id: string, name: string) => TaxonomyMutationResult
  deleteTag: (id: string) => TaxonomyMutationResult
  markSaved: (savedAt: string) => void
  applyImportedPayload: (payload: VaultPayload, savedAt: string) => void
  renameVault: (name: string) => Promise<RenameVaultResult>
  setSaveError: (code: ErrorCode, message: string) => void
  clear: () => void
}

const initialState = {
  payload: null,
  dirty: false,
  lastSavedAt: null,
  saveError: null
}

let saveTimer: ReturnType<typeof setTimeout> | null = null
let saveChain: Promise<void> = Promise.resolve()

function clearSaveTimer(): void {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
}

function scheduleVaultSave(): void {
  clearSaveTimer()
  saveTimer = setTimeout(() => {
    saveTimer = null
    void enqueueSave()
  }, SAVE_DEBOUNCE_MS)
}

async function saveNow(): Promise<void> {
  const state = useVaultStore.getState()
  if (!state.payload || !state.dirty) return
  if (typeof window === 'undefined' || !window.workbench) return

  const revision = state.payload.vault.revision
  const result = await window.workbench.vault.save({ payload: state.payload })
  const current = useVaultStore.getState()

  if (!result.ok) {
    current.setSaveError(result.error.code, result.error.message)
    return
  }

  if (current.payload && current.payload.vault.revision === revision) {
    current.markSaved(result.data.savedAt)
  } else if (current.dirty) {
    scheduleVaultSave()
  }
}

function enqueueSave(): Promise<void> {
  saveChain = saveChain.then(saveNow).catch(() => undefined)
  return saveChain
}

export async function flushVaultSave(): Promise<void> {
  clearSaveTimer()
  await enqueueSave()
}

/**
 * 切换或关闭密码库时调用：取消待执行的防抖保存并断开保存链。
 *
 * 保存链是模块级单例，不重置会让上一个库的残留任务在新库上触发，
 * 主进程虽会因 vaultId 不匹配拒绝写入，但会弹出误导性的保存错误。
 */
export function resetVaultSavePipeline(): void {
  clearSaveTimer()
  saveChain = Promise.resolve()
}

function nowIso(): string {
  return new Date().toISOString()
}

function withImageAsset(payload: VaultPayload, asset: ImageAsset | null | undefined): VaultPayload {
  if (!asset) return payload
  return { ...payload, images: { ...payload.images, [asset.id]: asset } }
}

function mergeTagNames(
  payload: VaultPayload,
  credential: Credential,
  names: readonly string[]
): { payload: VaultPayload; credential: Credential } | null {
  let tags: Tag[] = payload.tags
  const tagIds = [...new Set(credential.tagIds)]

  for (const rawName of names) {
    const name = sanitizeTaxonomyName(rawName)
    if (!isValidTaxonomyName(name)) continue

    let tag = tags.find(
      (entry) => normalizeTaxonomyName(entry.name) === normalizeTaxonomyName(name)
    )
    if (!tag) {
      tag = { id: crypto.randomUUID(), name }
      tags = [...tags, tag]
    }
    if (!tagIds.includes(tag.id)) tagIds.push(tag.id)
  }

  if (tagIds.length > 20) return null
  return {
    payload: { ...payload, tags },
    credential: { ...credential, tagIds }
  }
}

function findCredential(payload: VaultPayload, credentialId: string): Credential | undefined {
  return payload.credentials.find((credential) => credential.id === credentialId)
}

/** 内存中的密码库状态；解锁后由页面写入 payload，锁定或关闭时清空。 */
export const useVaultStore = create<VaultState>((set, get) => ({
  ...initialState,
  setPayload: (payload) => {
    clearSaveTimer()
    set({ payload, dirty: false, lastSavedAt: null, saveError: null })
  },
  updatePayload: (updater) =>
    set((state) => {
      if (!state.payload) return state
      const updated = updater(state.payload)
      const next: VaultPayload = {
        ...updated,
        vault: {
          ...updated.vault,
          revision: updated.vault.revision + 1,
          updatedAt: nowIso()
        }
      }
      scheduleVaultSave()
      return { ...state, payload: next, dirty: true }
    }),
  addCredential: (credential, options = {}) => {
    const payload = get().payload
    if (!payload || findCredential(payload, credential.id)) return false

    const merged = mergeTagNames(payload, credential, options.newTagNames ?? [])
    if (!merged) return false

    let next: VaultPayload = {
      ...merged.payload,
      credentials: [
        ...merged.payload.credentials,
        {
          ...merged.credential,
          items: normalizeDefaultItems(merged.credential.items),
          updatedAt: nowIso()
        }
      ]
    }
    next = withImageAsset(next, options.imageAsset)
    get().updatePayload(() => pruneUnusedImages(next))
    return true
  },
  updateCredential: (credential, options = {}) => {
    const payload = get().payload
    const existing = payload ? findCredential(payload, credential.id) : undefined
    if (!payload || !existing) return false

    const merged = mergeTagNames(payload, credential, options.newTagNames ?? [])
    if (!merged) return false

    const now = nowIso()
    const isBankCard = merged.credential.type === 'bank-card'
    const items = normalizeDefaultItems(merged.credential.items).map((item) => {
      const previous = existing.items.find((entry) => entry.id === item.id)
      if (!previous || !shouldRecordPasswordHistory(previous.password, item.password, isBankCard)) {
        return item
      }
      return {
        ...item,
        passwordHistory: appendPasswordHistory(item.passwordHistory, previous.password, now, () =>
          crypto.randomUUID()
        )
      }
    })

    const normalized = {
      ...merged.credential,
      items,
      updatedAt: now
    }
    let next: VaultPayload = {
      ...merged.payload,
      credentials: merged.payload.credentials.map((entry) =>
        entry.id === normalized.id ? normalized : entry
      )
    }
    next = withImageAsset(next, options.imageAsset)
    get().updatePayload(() => pruneUnusedImages(next))
    return true
  },
  applyBrowserSave: (input) => {
    const payload = get().payload
    if (!payload) return { status: 'locked' }

    const plan = planBrowserSave(payload, input, {
      newId: () => crypto.randomUUID(),
      now: () => nowIso()
    })

    if (plan.status === 'duplicate' || plan.credential === null) {
      return { status: 'duplicate' }
    }

    const options: CredentialSaveOptions = { newTagNames: plan.tagNames }
    const applied =
      plan.status === 'created'
        ? get().addCredential(plan.credential, options)
        : get().updateCredential(plan.credential, options)

    if (!applied) return { status: 'failed' }
    return {
      status: 'saved',
      result: { outcome: plan.status, credentialId: plan.credentialId }
    }
  },
  restoreItemPassword: (credentialId, itemId, entryId) => {
    const payload = get().payload
    const credential = payload ? findCredential(payload, credentialId) : undefined
    const item = credential?.items.find((entry) => entry.id === itemId)
    if (!item) return false

    const restored = restorePasswordHistory(
      item.passwordHistory,
      entryId,
      item.password,
      nowIso(),
      () => crypto.randomUUID()
    )
    if (!restored) return false

    const now = nowIso()
    get().updatePayload((current) => ({
      ...current,
      credentials: current.credentials.map((entry) =>
        entry.id !== credentialId
          ? entry
          : {
              ...entry,
              items: entry.items.map((entryItem) =>
                entryItem.id !== itemId
                  ? entryItem
                  : {
                      ...entryItem,
                      password: restored.currentPassword,
                      passwordHistory: restored.entries,
                      updatedAt: now
                    }
              ),
              updatedAt: now
            }
      )
    }))
    return true
  },
  deleteCredential: (credentialId) => {
    const payload = get().payload
    const credential = payload ? findCredential(payload, credentialId) : undefined
    if (!payload || !credential) return false
    if (payload.trash.length >= TRASH_LIMIT) return false

    const deletedAt = nowIso()
    get().updatePayload((current) => ({
      ...current,
      credentials: current.credentials.filter((entry) => entry.id !== credentialId),
      trash: [{ id: crypto.randomUUID(), credential, deletedAt }, ...current.trash]
    }))
    return true
  },
  restoreTrashEntry: (entryId) => {
    const payload = get().payload
    const entry = payload?.trash.find((item) => item.id === entryId)
    if (!payload || !entry) return false

    const now = nowIso()
    get().updatePayload((current) => {
      const restored = current.trash.find((item) => item.id === entryId)
      if (!restored) return current

      const credential: Credential = {
        ...restored.credential,
        // 同 id 已存在时换新 id，保证恢复一定成功。
        id: current.credentials.some((item) => item.id === restored.credential.id)
          ? crypto.randomUUID()
          : restored.credential.id,
        // 标签可能已被删除，恢复时忽略缺失标签。
        tagIds: restored.credential.tagIds.filter((tagId) =>
          current.tags.some((tag) => tag.id === tagId)
        ),
        updatedAt: now
      }

      return {
        ...current,
        credentials: [...current.credentials, credential],
        trash: current.trash.filter((item) => item.id !== entryId)
      }
    })
    return true
  },
  purgeTrashEntry: (entryId) => {
    const payload = get().payload
    if (!payload?.trash.some((entry) => entry.id === entryId)) return
    get().updatePayload((current) =>
      pruneUnusedImages({
        ...current,
        trash: current.trash.filter((entry) => entry.id !== entryId)
      })
    )
  },
  emptyTrash: () => {
    const payload = get().payload
    if (!payload || payload.trash.length === 0) return
    get().updatePayload((current) => pruneUnusedImages({ ...current, trash: [] }))
  },
  toggleFavorite: (credentialId) => {
    const payload = get().payload
    if (!payload || !findCredential(payload, credentialId)) return
    get().updatePayload((current) => ({
      ...current,
      credentials: current.credentials.map((entry) =>
        entry.id === credentialId
          ? { ...entry, favorite: !entry.favorite, updatedAt: nowIso() }
          : entry
      )
    }))
  },
  togglePinned: (credentialId) => {
    const payload = get().payload
    if (!payload || !findCredential(payload, credentialId)) return
    get().updatePayload((current) => ({
      ...current,
      credentials: current.credentials.map((entry) =>
        entry.id === credentialId ? { ...entry, pinned: !entry.pinned, updatedAt: nowIso() } : entry
      )
    }))
  },
  markCredentialUsed: (credentialId) => {
    const payload = get().payload
    if (!payload || !findCredential(payload, credentialId)) return
    const usedAt = nowIso()
    get().updatePayload((current) => ({
      ...current,
      credentials: current.credentials.map((entry) =>
        entry.id === credentialId ? { ...entry, lastUsedAt: usedAt } : entry
      )
    }))
  },
  createTag: (name) => {
    const payload = get().payload
    if (!payload) return { ok: false, reason: 'not-found' }
    const sanitized = sanitizeTaxonomyName(name)
    if (!isValidTaxonomyName(sanitized)) return { ok: false, reason: 'invalid' }
    if (hasDuplicateTaxonomyName(payload.tags, sanitized)) {
      return { ok: false, reason: 'duplicate' }
    }

    const tag: Tag = { id: crypto.randomUUID(), name: sanitized }
    get().updatePayload((current) => ({ ...current, tags: [...current.tags, tag] }))
    return { ok: true, id: tag.id }
  },
  renameTag: (id, name) => {
    const payload = get().payload
    const tag = payload?.tags.find((entry) => entry.id === id)
    if (!payload || !tag) return { ok: false, reason: 'not-found' }
    const sanitized = sanitizeTaxonomyName(name)
    if (!isValidTaxonomyName(sanitized)) return { ok: false, reason: 'invalid' }
    if (hasDuplicateTaxonomyName(payload.tags, sanitized, id)) {
      return { ok: false, reason: 'duplicate' }
    }

    get().updatePayload((current) => ({
      ...current,
      tags: current.tags.map((entry) => (entry.id === id ? { ...entry, name: sanitized } : entry))
    }))
    return { ok: true, id }
  },
  deleteTag: (id) => {
    const payload = get().payload
    const tag = payload?.tags.find((entry) => entry.id === id)
    if (!payload || !tag) return { ok: false, reason: 'not-found' }

    get().updatePayload((current) => ({
      ...current,
      tags: current.tags.filter((entry) => entry.id !== id),
      credentials: current.credentials.map((entry) =>
        entry.tagIds.includes(id)
          ? {
              ...entry,
              tagIds: entry.tagIds.filter((tagId) => tagId !== id),
              updatedAt: nowIso()
            }
          : entry
      )
    }))
    return { ok: true, id }
  },
  markSaved: (savedAt) => set({ lastSavedAt: savedAt, dirty: false, saveError: null }),
  applyImportedPayload: (payload, savedAt) => {
    clearSaveTimer()
    set({ payload, dirty: false, lastSavedAt: savedAt, saveError: null })
  },
  renameVault: async (name) => {
    const state = get()
    const payload = state.payload
    if (!payload) {
      return { ok: false, code: 'E_LOCKED', message: ERROR_MESSAGES.E_LOCKED }
    }

    const parsed = vaultNameSchema.safeParse(name)
    if (!parsed.success) {
      return { ok: false, code: 'E_INVALID_INPUT', message: VAULT_NAME_INVALID_MESSAGE }
    }

    const nextName = parsed.data
    if (nextName === payload.vault.name) return { ok: true, name: nextName }
    if (typeof window === 'undefined' || !window.workbench) {
      return { ok: false, code: 'E_SAVE_FAILED', message: ERROR_MESSAGES.E_SAVE_FAILED }
    }

    const previousVault = payload.vault
    const previousDirty = state.dirty
    const previousSavedAt = state.lastSavedAt
    get().updatePayload((current) => ({
      ...current,
      vault: { ...current.vault, name: nextName }
    }))
    const renamedRevision = get().payload?.vault.revision

    await flushVaultSave()

    const after = get()
    if (after.saveError) {
      const failure = after.saveError
      set((current) => {
        if (!current.payload) return current
        const unchangedRevision = current.payload.vault.revision === renamedRevision
        return {
          ...current,
          payload: {
            ...current.payload,
            vault: {
              ...current.payload.vault,
              name: previousVault.name,
              ...(unchangedRevision
                ? { revision: previousVault.revision, updatedAt: previousVault.updatedAt }
                : {})
            }
          },
          dirty: unchangedRevision ? previousDirty : current.dirty,
          lastSavedAt: unchangedRevision ? previousSavedAt : current.lastSavedAt
        }
      })
      if (previousDirty) scheduleVaultSave()
      return { ok: false, code: failure.code, message: failure.message }
    }

    return { ok: true, name: nextName }
  },
  setSaveError: (code, message) => set({ saveError: { code, message } }),
  clear: () => {
    resetVaultSavePipeline()
    set(initialState)
  }
}))
