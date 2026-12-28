// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SAVE_DEBOUNCE_MS } from '@shared/constants'
import type { Credential, CredentialItem, ImageAsset, VaultPayload } from '@shared/types/vault'
import {
  flushVaultSave,
  resetVaultSavePipeline,
  useVaultStore,
  VAULT_NAME_INVALID_MESSAGE
} from '../../../renderer/src/stores/vault-store'

const NOW = '2026-12-17T00:00:00.000Z'
const IMAGE_A = 'a'.repeat(64)
const IMAGE_B = 'b'.repeat(64)

function imageAsset(id: string): ImageAsset {
  return {
    id,
    mime: 'image/png',
    size: 3,
    sha256: id,
    data: 'AAEC',
    createdAt: NOW
  }
}

function credential(overrides: Partial<Credential> = {}): Credential {
  return {
    id: 'c1',
    name: '示例凭据',
    type: 'website',
    url: '',
    typeFields: {},
    imageId: null,
    tagIds: [],
    notes: '',
    favorite: false,
    pinned: false,
    items: [],
    createdAt: NOW,
    updatedAt: NOW,
    lastUsedAt: null,
    ...overrides
  }
}

function payload(): VaultPayload {
  return {
    trash: [],
    schemaVersion: 5,
    vault: {
      id: 'vault-1',
      name: '测试密码库',
      createdAt: NOW,
      updatedAt: NOW,
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    tags: [{ id: 'tag-1', name: '内部' }],
    images: { [IMAGE_A]: imageAsset(IMAGE_A) },
    credentials: [
      credential({
        id: 'c1',
        imageId: IMAGE_A,
        tagIds: ['tag-1']
      })
    ]
  }
}

beforeEach(() => {
  useVaultStore.getState().setPayload(payload())
})

afterEach(() => {
  useVaultStore.getState().clear()
  Reflect.deleteProperty(window, 'workbench')
})

describe('凭据 action', () => {
  it('一次添加只递增一次 revision，并合并新标签与图片', () => {
    const added = credential({
      id: 'c2',
      name: '游戏主号',
      type: 'game',
      typeFields: { platform: 'Steam' },
      imageId: IMAGE_B,
      tagIds: ['tag-1']
    })

    const result = useVaultStore.getState().addCredential(added, {
      imageAsset: imageAsset(IMAGE_B),
      newTagNames: ['  新标签  ']
    })

    const state = useVaultStore.getState()
    expect(result).toBe(true)
    expect(state.payload?.vault.revision).toBe(2)
    expect(state.payload?.credentials).toHaveLength(2)
    expect(state.payload?.tags.some((tag) => tag.name === '新标签')).toBe(true)
    const saved = state.payload?.credentials.find((entry) => entry.id === 'c2')
    expect(saved?.tagIds).toHaveLength(2)
    expect(state.payload?.images[IMAGE_B]).toBeTruthy()
  })

  it('删除凭据移入回收站并保留其图片', () => {
    useVaultStore.getState().addCredential(credential({ id: 'c2', imageId: IMAGE_B }), {
      imageAsset: imageAsset(IMAGE_B)
    })
    useVaultStore.getState().deleteCredential('c2')

    const state = useVaultStore.getState()
    expect(state.payload?.credentials.map((entry) => entry.id)).toEqual(['c1'])
    expect(state.payload?.images[IMAGE_A]).toBeTruthy()
    // 回收站中的凭据仍可能恢复，图片引用必须保留。
    expect(state.payload?.images[IMAGE_B]).toBeTruthy()
    expect(state.payload?.trash).toHaveLength(1)
    expect(state.payload?.vault.revision).toBe(3)
  })

  it('收藏切换只影响目标凭据并递增一次 revision', () => {
    useVaultStore.getState().toggleFavorite('c1')
    const state = useVaultStore.getState()
    expect(state.payload?.vault.revision).toBe(2)
    expect(state.payload?.credentials[0].favorite).toBe(true)
  })

  it('记录最近使用只更新 lastUsedAt 并保持更新时间', () => {
    const before = useVaultStore.getState().payload?.credentials[0]
    useVaultStore.getState().markCredentialUsed('c1')
    const state = useVaultStore.getState()
    const after = state.payload?.credentials[0]

    expect(state.payload?.vault.revision).toBe(2)
    expect(state.dirty).toBe(true)
    expect(after?.lastUsedAt).not.toBeNull()
    expect(after?.updatedAt).toBe(before?.updatedAt)
    expect(after?.name).toBe(before?.name)
  })

  it('记录不存在的凭据不改变密码库', () => {
    useVaultStore.getState().markCredentialUsed('missing')
    const state = useVaultStore.getState()
    expect(state.payload?.vault.revision).toBe(1)
    expect(state.dirty).toBe(false)
  })

  it('提交时归一化多个默认账号项', () => {
    const result = useVaultStore.getState().updateCredential(
      credential({
        id: 'c1',
        items: [
          {
            passwordHistory: [],
            id: 'i1',
            name: '主号',
            username: '',
            password: '',
            notes: '',
            isDefault: true,
            createdAt: NOW,
            updatedAt: NOW
          },
          {
            passwordHistory: [],
            id: 'i2',
            name: '备用',
            username: '',
            password: '',
            notes: '',
            isDefault: true,
            createdAt: NOW,
            updatedAt: NOW
          }
        ]
      })
    )
    expect(result).toBe(true)
    expect(
      useVaultStore.getState().payload?.credentials[0].items.map((item) => item.isDefault)
    ).toEqual([false, true])
  })
})

function item(overrides: Partial<CredentialItem> = {}): CredentialItem {
  return {
    passwordHistory: [],
    id: 'i1',
    name: '主号',
    username: 'user@example.test',
    password: 'old-secret',
    notes: '',
    isDefault: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides
  }
}

function payloadWithItem(
  itemOverrides: Partial<CredentialItem> = {},
  credentialOverrides: Partial<Credential> = {}
): VaultPayload {
  const base = payload()
  return {
    ...base,
    credentials: [credential({ id: 'c1', items: [item(itemOverrides)], ...credentialOverrides })]
  }
}

describe('密码历史', () => {
  it('改密时把旧密码追加进历史', () => {
    useVaultStore.getState().setPayload(payloadWithItem())
    const current = useVaultStore.getState().payload?.credentials[0]
    if (!current) throw new Error('fixture missing')

    const result = useVaultStore.getState().updateCredential({
      ...current,
      items: [{ ...current.items[0], password: 'new-secret' }]
    })

    expect(result).toBe(true)
    const saved = useVaultStore.getState().payload?.credentials[0].items[0]
    expect(saved?.password).toBe('new-secret')
    expect(saved?.passwordHistory).toHaveLength(1)
    expect(saved?.passwordHistory[0]?.value).toBe('old-secret')
  })

  it('银行卡 PIN 不记录历史', () => {
    useVaultStore.getState().setPayload(payloadWithItem({}, { type: 'bank-card' }))
    const current = useVaultStore.getState().payload?.credentials[0]
    if (!current) throw new Error('fixture missing')

    useVaultStore.getState().updateCredential({
      ...current,
      items: [{ ...current.items[0], password: '001235' }]
    })

    const saved = useVaultStore.getState().payload?.credentials[0].items[0]
    expect(saved?.password).toBe('001235')
    expect(saved?.passwordHistory).toEqual([])
  })

  it('新旧密码相同不记录历史', () => {
    useVaultStore.getState().setPayload(payloadWithItem())
    const current = useVaultStore.getState().payload?.credentials[0]
    if (!current) throw new Error('fixture missing')

    useVaultStore.getState().updateCredential({
      ...current,
      items: [{ ...current.items[0], notes: '改了备注' }]
    })

    expect(useVaultStore.getState().payload?.credentials[0].items[0]?.passwordHistory).toEqual([])
  })

  it('空旧密码不记录历史', () => {
    useVaultStore.getState().setPayload(payloadWithItem({ password: '' }))
    const current = useVaultStore.getState().payload?.credentials[0]
    if (!current) throw new Error('fixture missing')

    useVaultStore.getState().updateCredential({
      ...current,
      items: [{ ...current.items[0], password: 'new-secret' }]
    })

    expect(useVaultStore.getState().payload?.credentials[0].items[0]?.passwordHistory).toEqual([])
  })

  it('恢复历史密码：该条移出历史，原当前密码进入历史', () => {
    useVaultStore.getState().setPayload(
      payloadWithItem({
        password: 'current-secret',
        passwordHistory: [
          { id: 'e1', value: 'newest-old', changedAt: NOW },
          { id: 'e2', value: 'target-old', changedAt: NOW }
        ]
      })
    )

    const result = useVaultStore.getState().restoreItemPassword('c1', 'i1', 'e2')

    expect(result).toBe(true)
    const saved = useVaultStore.getState().payload?.credentials[0].items[0]
    expect(saved?.password).toBe('target-old')
    expect(saved?.passwordHistory.map((entry) => entry.value)).toEqual([
      'current-secret',
      'newest-old'
    ])
  })

  it('恢复不存在的条目返回 false 且不改数据', () => {
    useVaultStore
      .getState()
      .setPayload(
        payloadWithItem({ passwordHistory: [{ id: 'e1', value: 'old', changedAt: NOW }] })
      )

    expect(useVaultStore.getState().restoreItemPassword('c1', 'i1', 'missing')).toBe(false)
    expect(useVaultStore.getState().payload?.credentials[0].items[0]?.password).toBe('old-secret')
  })
})

describe('回收站 action', () => {
  it('删除凭据移入回收站并保留账号项与历史', () => {
    useVaultStore.getState().setPayload(
      payloadWithItem({
        passwordHistory: [{ id: 'e1', value: 'old-secret', changedAt: NOW }]
      })
    )

    expect(useVaultStore.getState().deleteCredential('c1')).toBe(true)

    const state = useVaultStore.getState()
    expect(state.payload?.credentials).toEqual([])
    expect(state.payload?.trash).toHaveLength(1)
    expect(state.payload?.trash[0]?.credential.id).toBe('c1')
    expect(state.payload?.trash[0]?.credential.items[0]?.passwordHistory).toHaveLength(1)
  })

  it('回收站满 5000 条时拒绝删除', () => {
    const base = payload()
    const trash = Array.from({ length: 5000 }, (_, index) => ({
      id: `t${index}`,
      credential: credential({ id: `c${index}` }),
      deletedAt: NOW
    }))
    useVaultStore.getState().setPayload({ ...base, trash })

    expect(useVaultStore.getState().deleteCredential('c1')).toBe(false)
    expect(useVaultStore.getState().payload?.credentials).toHaveLength(1)
    expect(useVaultStore.getState().payload?.trash).toHaveLength(5000)
  })

  it('恢复回收站凭据', () => {
    const base = payload()
    const deleted = credential({ id: 'c9', name: '已删除', items: [item()] })
    useVaultStore.getState().setPayload({
      ...base,
      credentials: [],
      trash: [{ id: 't1', credential: deleted, deletedAt: NOW }]
    })

    expect(useVaultStore.getState().restoreTrashEntry('t1')).toBe(true)

    const state = useVaultStore.getState()
    expect(state.payload?.trash).toEqual([])
    expect(state.payload?.credentials).toHaveLength(1)
    expect(state.payload?.credentials[0]?.name).toBe('已删除')
    expect(state.payload?.credentials[0]?.items[0]?.password).toBe('old-secret')
  })

  it('恢复时同 id 已存在则生成新 id', () => {
    const base = payload()
    useVaultStore.getState().setPayload({
      ...base,
      trash: [{ id: 't1', credential: credential({ id: 'c1' }), deletedAt: NOW }]
    })

    expect(useVaultStore.getState().restoreTrashEntry('t1')).toBe(true)

    const credentials = useVaultStore.getState().payload?.credentials ?? []
    expect(credentials).toHaveLength(2)
    expect(credentials[0]?.id).toBe('c1')
    expect(credentials[1]?.id).not.toBe('c1')
  })

  it('恢复时忽略已删除的标签', () => {
    const base = payload()
    useVaultStore.getState().setPayload({
      ...base,
      credentials: [],
      tags: [],
      trash: [
        {
          id: 't1',
          credential: credential({ id: 'c9', tagIds: ['tag-1', 'tag-2'] }),
          deletedAt: NOW
        }
      ]
    })

    expect(useVaultStore.getState().restoreTrashEntry('t1')).toBe(true)
    expect(useVaultStore.getState().payload?.credentials[0]?.tagIds).toEqual([])
  })

  it('永久删除回收站条目', () => {
    const base = payload()
    useVaultStore.getState().setPayload({
      ...base,
      credentials: [],
      trash: [
        { id: 't1', credential: credential({ id: 'c9' }), deletedAt: NOW },
        { id: 't2', credential: credential({ id: 'c10' }), deletedAt: NOW }
      ]
    })

    useVaultStore.getState().purgeTrashEntry('t1')

    const trash = useVaultStore.getState().payload?.trash ?? []
    expect(trash.map((entry) => entry.id)).toEqual(['t2'])
  })

  it('永久删除回收站条目后清理其图片', () => {
    const base = payload()
    useVaultStore.getState().setPayload({
      ...base,
      images: { ...base.images, [IMAGE_B]: imageAsset(IMAGE_B) },
      credentials: [],
      trash: [{ id: 't1', credential: credential({ id: 'c9', imageId: IMAGE_B }), deletedAt: NOW }]
    })

    useVaultStore.getState().purgeTrashEntry('t1')

    expect(useVaultStore.getState().payload?.images[IMAGE_B]).toBeUndefined()
  })

  it('清空回收站', () => {
    const base = payload()
    useVaultStore.getState().setPayload({
      ...base,
      credentials: [],
      trash: [
        { id: 't1', credential: credential({ id: 'c9' }), deletedAt: NOW },
        { id: 't2', credential: credential({ id: 'c10' }), deletedAt: NOW }
      ]
    })

    useVaultStore.getState().emptyTrash()

    expect(useVaultStore.getState().payload?.trash).toEqual([])
    expect(useVaultStore.getState().payload?.credentials).toEqual([])
  })

  it('恢复不存在的条目返回 false', () => {
    expect(useVaultStore.getState().restoreTrashEntry('missing')).toBe(false)
    expect(useVaultStore.getState().payload?.credentials).toHaveLength(1)
  })
})

describe('标签 action', () => {
  it('删除标签解除凭据关联但不删除凭据', () => {
    expect(useVaultStore.getState().deleteTag('tag-1')).toEqual({ ok: true, id: 'tag-1' })
    const state = useVaultStore.getState()
    expect(state.payload?.tags).toEqual([])
    expect(state.payload?.credentials[0].tagIds).toEqual([])
    expect(state.payload?.credentials).toHaveLength(1)
  })

  it('重名标签被拒绝', () => {
    expect(useVaultStore.getState().createTag('内部')).toEqual({ ok: false, reason: 'duplicate' })
  })

  it('重命名为自身名称允许，重复名称拒绝', () => {
    expect(useVaultStore.getState().renameTag('tag-1', '内部')).toEqual({
      ok: true,
      id: 'tag-1'
    })
    expect(useVaultStore.getState().renameTag('tag-1', '  内部 ')).toEqual({
      ok: true,
      id: 'tag-1'
    })
  })
})

describe('applyBrowserSave', () => {
  const base = {
    name: '新站点',
    type: 'website' as const,
    username: 'new@example.test',
    password: '001234',
    url: 'https://new.test',
    tagNames: [] as string[]
  }

  it('没有匹配凭据时新建并只递增一次 revision', () => {
    const before = useVaultStore.getState().payload?.vault.revision
    const outcome = useVaultStore.getState().applyBrowserSave(base)

    expect(outcome.status).toBe('saved')
    if (outcome.status !== 'saved') return
    expect(outcome.result.outcome).toBe('created')

    const state = useVaultStore.getState()
    expect(state.payload?.vault.revision).toBe((before ?? 0) + 1)
    const created = state.payload?.credentials.find(
      (entry) => entry.id === outcome.result.credentialId
    )
    expect(created?.name).toBe('新站点')
    // 与表单保存一致：网址按既有规则规范化（补全协议与末尾斜杠）。
    expect(created?.url).toBe('https://new.test/')
    expect(created?.items).toHaveLength(1)
    expect(created?.items[0]?.username).toBe('new@example.test')
    expect(created?.items[0]?.password).toBe('001234')
    expect(created?.items[0]?.isDefault).toBe(true)
  })

  it('同站点不同用户名时并入既有凭据', () => {
    useVaultStore
      .getState()
      .addCredential(credential({ id: 'c2', name: '站点', url: 'https://site.test' }))

    const outcome = useVaultStore.getState().applyBrowserSave({
      ...base,
      name: '站点',
      url: 'https://site.test',
      username: 'second@example.test'
    })

    expect(outcome.status).toBe('saved')
    if (outcome.status !== 'saved') return
    expect(outcome.result.outcome).toBe('merged')
    expect(outcome.result.credentialId).toBe('c2')

    const merged = useVaultStore.getState().payload?.credentials.find((entry) => entry.id === 'c2')
    expect(merged?.items).toHaveLength(1)
    expect(merged?.items[0]?.username).toBe('second@example.test')
  })

  it('同站点同用户名时判定重复且不改变密码库', () => {
    useVaultStore
      .getState()
      .addCredential(credential({ id: 'c2', name: '站点', url: 'https://site.test' }))
    useVaultStore.getState().applyBrowserSave({
      ...base,
      name: '站点',
      url: 'https://site.test',
      username: 'same@example.test'
    })

    const before = JSON.stringify(useVaultStore.getState().payload)
    const outcome = useVaultStore.getState().applyBrowserSave({
      ...base,
      name: '站点',
      url: 'https://site.test',
      username: 'same@example.test'
    })

    expect(outcome.status).toBe('duplicate')
    expect(JSON.stringify(useVaultStore.getState().payload)).toBe(before)
  })

  it('复用既有标签且不新建同名标签', () => {
    useVaultStore.getState().applyBrowserSave({ ...base, tagNames: ['  内部  ', '内部'] })

    const state = useVaultStore.getState()
    expect(state.payload?.tags.filter((tag) => tag.name === '内部')).toHaveLength(1)
    const created = state.payload?.credentials.find((entry) => entry.name === '新站点')
    expect(created?.tagIds).toEqual(['tag-1'])
  })

  it('密码库未解锁时返回 locked', () => {
    useVaultStore.getState().clear()
    expect(useVaultStore.getState().applyBrowserSave(base)).toEqual({ status: 'locked' })
  })
})

function installSaveApi(
  save: (input: { payload: VaultPayload }) => Promise<
    | { ok: true; data: { savedAt: string; revision: number } }
    | {
        ok: false
        error: { code: 'E_FILE_MODIFIED' | 'E_FILE_LOCKED' | 'E_SAVE_FAILED'; message: string }
      }
  >
) {
  const api = { vault: { save: vi.fn(save) } }
  Object.defineProperty(window, 'workbench', {
    configurable: true,
    writable: true,
    value: api
  })
  return api
}

describe('renameVault', () => {
  it('去首尾空白后立即原子保存并递增 revision', async () => {
    const api = installSaveApi(async (input) => ({
      ok: true,
      data: { savedAt: '2026-12-19T01:00:00.000Z', revision: input.payload.vault.revision }
    }))

    const result = await useVaultStore.getState().renameVault('  工作密码库  ')

    expect(result).toEqual({ ok: true, name: '工作密码库' })
    expect(api.vault.save).toHaveBeenCalledTimes(1)
    const saved = api.vault.save.mock.calls[0]?.[0]
    expect(saved?.payload.vault.name).toBe('工作密码库')
    const state = useVaultStore.getState()
    expect(state.payload?.vault.name).toBe('工作密码库')
    expect(state.payload?.vault.revision).toBe(2)
    expect(state.dirty).toBe(false)
    expect(state.saveError).toBeNull()
    expect(state.lastSavedAt).toBe('2026-12-19T01:00:00.000Z')
  })

  it('空名称或超长名称被拒绝且不改变数据', async () => {
    const api = installSaveApi(async () => ({
      ok: true,
      data: { savedAt: NOW, revision: 2 }
    }))
    const before = useVaultStore.getState().payload

    for (const invalid of ['', '   ', 'a'.repeat(65)]) {
      expect(await useVaultStore.getState().renameVault(invalid)).toEqual({
        ok: false,
        code: 'E_INVALID_INPUT',
        message: VAULT_NAME_INVALID_MESSAGE
      })
    }

    expect(api.vault.save).not.toHaveBeenCalled()
    expect(useVaultStore.getState().payload).toBe(before)
  })

  it('名称未变化视为无操作且不触发保存', async () => {
    const api = installSaveApi(async () => ({
      ok: true,
      data: { savedAt: NOW, revision: 2 }
    }))

    expect(await useVaultStore.getState().renameVault(' 测试密码库 ')).toEqual({
      ok: true,
      name: '测试密码库'
    })
    expect(api.vault.save).not.toHaveBeenCalled()
    expect(useVaultStore.getState().payload?.vault.revision).toBe(1)
    expect(useVaultStore.getState().dirty).toBe(false)
  })

  it('保存失败时恢复原名称并返回固定错误', async () => {
    installSaveApi(async () => ({
      ok: false,
      error: { code: 'E_FILE_MODIFIED', message: '密码库文件已被其他程序修改' }
    }))

    const result = await useVaultStore.getState().renameVault('工作密码库')

    expect(result).toEqual({
      ok: false,
      code: 'E_FILE_MODIFIED',
      message: '密码库文件已被其他程序修改'
    })
    const state = useVaultStore.getState()
    expect(state.payload?.vault.name).toBe('测试密码库')
    expect(state.payload?.vault.revision).toBe(1)
    expect(state.payload?.vault.updatedAt).toBe(NOW)
    expect(state.dirty).toBe(false)
    expect(state.saveError).toEqual({
      code: 'E_FILE_MODIFIED',
      message: '密码库文件已被其他程序修改'
    })
  })

  it('密码库未解锁时拒绝改名', async () => {
    installSaveApi(async () => ({
      ok: true,
      data: { savedAt: NOW, revision: 2 }
    }))
    useVaultStore.getState().clear()

    expect(await useVaultStore.getState().renameVault('工作密码库')).toEqual({
      ok: false,
      code: 'E_LOCKED',
      message: '密码库已锁定，请先解锁'
    })
  })
})

describe('切换密码库时的保存管线清理', () => {
  it('resetVaultSavePipeline 取消待执行的防抖保存', async () => {
    vi.useFakeTimers()
    try {
      const api = installSaveApi(async () => ({ ok: true, data: { savedAt: NOW, revision: 2 } }))
      useVaultStore.getState().updatePayload((current) => ({
        ...current,
        vault: { ...current.vault, name: '未落盘' }
      }))
      expect(useVaultStore.getState().dirty).toBe(true)

      resetVaultSavePipeline()
      vi.advanceTimersByTime(SAVE_DEBOUNCE_MS * 4)
      await Promise.resolve()

      expect(api.vault.save).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('clear 后不再有残留的保存任务', async () => {
    const api = installSaveApi(async () => ({ ok: true, data: { savedAt: NOW, revision: 2 } }))
    useVaultStore.getState().updatePayload((current) => ({
      ...current,
      vault: { ...current.vault, name: '切换前' }
    }))

    useVaultStore.getState().clear()
    await flushVaultSave()

    expect(api.vault.save).not.toHaveBeenCalled()
    expect(useVaultStore.getState().payload).toBeNull()
    expect(useVaultStore.getState().dirty).toBe(false)
  })
})
