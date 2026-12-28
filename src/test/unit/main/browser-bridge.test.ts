import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { BRIDGE_PROTOCOL_VERSION } from '@shared/constants'
import type { SaveCredentialPayload, SaveCredentialResult } from '@shared/types/bridge'
import type { VaultPayload } from '@shared/types/vault'
import { BrowserSaveError } from '../../../main/services/browser-save-bridge'
import { createBrowserBridge } from '../../../main/services/browser-bridge'
import { SessionService } from '../../../main/services/session'

const NOW = '2026-12-24T00:00:00.000Z'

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
    tags: [],
    images: {},
    credentials: [
      {
        id: 'c1',
        name: '示例站点',
        type: 'website',
        url: 'https://example.com',
        typeFields: {},
        imageId: null,
        tagIds: [],
        notes: 'notes-secret',
        favorite: false,
        pinned: false,
        items: [
          {
            passwordHistory: [],
            id: 'i1',
            name: '主号',
            username: 'user@example.test',
            password: 'password-secret',
            notes: '',
            isDefault: true,
            createdAt: NOW,
            updatedAt: NOW
          }
        ],
        createdAt: NOW,
        updatedAt: NOW,
        lastUsedAt: NOW
      },
      {
        id: 'c2',
        name: '其他站点',
        type: 'website',
        url: 'https://other.test',
        typeFields: {},
        imageId: null,
        tagIds: [],
        notes: '',
        favorite: false,
        pinned: false,
        items: [],
        createdAt: NOW,
        updatedAt: NOW,
        lastUsedAt: null
      }
    ]
  }
}

function createSession(
  options: { status?: 'unlocked' | 'locked'; payload?: VaultPayload | null } = {}
) {
  const status = options.status ?? 'unlocked'
  return {
    getSession: () => ({
      status,
      filePath: 'C:/vaults/mine.vault',
      vaultName: '测试密码库'
    }),
    getUnlockedPayload: () => (status === 'unlocked' ? (options.payload ?? payload()) : null)
  } as unknown as SessionService
}

function createBridge(session: SessionService, maxMessagesPerSecond = 30) {
  return createBrowserBridge({ session, hostVersion: '0.2.0-test', maxMessagesPerSecond })
}

function request(type: string, data?: unknown, protocolVersion = BRIDGE_PROTOCOL_VERSION) {
  return { protocolVersion, requestId: 'req-1', type, payload: data }
}

describe('桥接协议校验', () => {
  it('PING 返回协议版本、host 版本与运行状态', async () => {
    const response = await createBridge(createSession()).handle(request('PING'))
    expect(response).toEqual({
      protocolVersion: BRIDGE_PROTOCOL_VERSION,
      requestId: 'req-1',
      ok: true,
      data: {
        protocolVersion: BRIDGE_PROTOCOL_VERSION,
        hostVersion: '0.2.0-test',
        appRunning: true
      }
    })
  })

  it('协议版本不匹配返回 E_PROTOCOL_VERSION', async () => {
    // 当前版本为 2，故意用旧版本 1 验证升级后旧扩展会被拒。
    const response = await createBridge(createSession()).handle(request('PING', undefined, 1))
    expect(response.ok).toBe(false)
    expect(response.error?.code).toBe('E_PROTOCOL_VERSION')
  })

  it('未知消息类型返回 E_UNKNOWN_TYPE', async () => {
    const response = await createBridge(createSession()).handle(request('DELETE_VAULT'))
    expect(response.error?.code).toBe('E_UNKNOWN_TYPE')
  })

  it('非法信封返回 E_INVALID_MESSAGE 且不带 requestId', async () => {
    const response = await createBridge(createSession()).handle({ type: 'PING' })
    expect(response.error?.code).toBe('E_INVALID_MESSAGE')
    expect(response.requestId).toBe('')
  })

  it('超过每秒上限返回 E_RATE_LIMITED', async () => {
    let now = 0
    const bridge = createBrowserBridge({
      session: createSession(),
      hostVersion: '0.2.0-test',
      maxMessagesPerSecond: 2,
      now: () => now
    })

    expect((await bridge.handle(request('PING'))).ok).toBe(true)
    expect((await bridge.handle(request('PING'))).ok).toBe(true)
    expect((await bridge.handle(request('PING'))).error?.code).toBe('E_RATE_LIMITED')

    now = 1_000
    expect((await bridge.handle(request('PING'))).ok).toBe(true)
  })
})

describe('GET_VAULT_STATUS', () => {
  it('返回会话状态与密码库名称，不含文件路径', async () => {
    const response = await createBridge(createSession()).handle(request('GET_VAULT_STATUS'))
    expect(response.data).toEqual({ status: 'unlocked', vaultName: '测试密码库' })
    expect(JSON.stringify(response)).not.toContain('C:/vaults/mine.vault')
  })

  it('锁定态返回 locked', async () => {
    const response = await createBridge(createSession({ status: 'locked' })).handle(
      request('GET_VAULT_STATUS')
    )
    expect(response.data).toEqual({ status: 'locked', vaultName: '测试密码库' })
  })

  it('会话保存新名称后返回改名后的密码库名称', async () => {
    const directory = await fs.mkdtemp(join(tmpdir(), 'keynest-bridge-'))
    const session = new SessionService({
      appVersion: '0.2.0-test',
      kdf: { n: 16384, r: 8, p: 1 },
      autoLockCheckIntervalMs: 1_000,
      lockWaitMs: 50
    })
    try {
      session.bootstrap()
      const created = await session.create({
        path: join(directory, 'test.vault'),
        name: '原名',
        password: 'correct horse battery staple',
        autoLockMinutes: 0
      })
      await session.save({
        ...created.payload,
        vault: {
          ...created.payload.vault,
          name: '新名称',
          revision: 2,
          updatedAt: new Date().toISOString()
        }
      })

      const response = await createBridge(session).handle(request('GET_VAULT_STATUS'))
      expect(response.data).toEqual({ status: 'unlocked', vaultName: '新名称' })
    } finally {
      await session.dispose()
      await fs.rm(directory, { recursive: true, force: true })
    }
  })
})

describe('GET_MATCHES', () => {
  it('只返回匹配当前站点的凭据摘要', async () => {
    const response = await createBridge(createSession()).handle(
      request('GET_MATCHES', { origin: 'https://example.com' })
    )

    expect(response.ok).toBe(true)
    expect(response.data).toEqual({
      matches: [
        {
          credentialId: 'c1',
          name: '示例站点',
          type: 'website',
          username: 'user@example.test',
          itemCount: 1,
          items: [{ itemId: 'i1', name: '主号', username: 'user@example.test' }]
        }
      ]
    })
  })

  it('摘要不含密码、备注与密码历史', async () => {
    const response = await createBridge(createSession()).handle(
      request('GET_MATCHES', { origin: 'https://example.com' })
    )
    const serialized = JSON.stringify(response)
    expect(serialized).not.toContain('password-secret')
    expect(serialized).not.toContain('notes-secret')
    expect(serialized).not.toContain('passwordHistory')
  })

  it('锁定态返回 E_LOCKED', async () => {
    const response = await createBridge(createSession({ status: 'locked' })).handle(
      request('GET_MATCHES', { origin: 'https://example.com' })
    )
    expect(response.error?.code).toBe('E_LOCKED')
  })

  it('缺少 origin 返回 E_INVALID_MESSAGE', async () => {
    const response = await createBridge(createSession()).handle(request('GET_MATCHES', {}))
    expect(response.error?.code).toBe('E_INVALID_MESSAGE')
  })

  it('站点不匹配时返回空列表', async () => {
    const response = await createBridge(createSession()).handle(
      request('GET_MATCHES', { origin: 'https://unknown.test' })
    )
    expect(response.data).toEqual({ matches: [] })
  })
})

describe('GET_FILL_DATA', () => {
  it('返回选定账号项的用户名与密码', async () => {
    const response = await createBridge(createSession()).handle(
      request('GET_FILL_DATA', { credentialId: 'c1', origin: 'https://example.com' })
    )
    expect(response.data).toEqual({
      credentialName: '示例站点',
      itemName: '主号',
      username: 'user@example.test',
      password: 'password-secret'
    })
  })

  it('未知凭据返回 E_NOT_FOUND', async () => {
    const response = await createBridge(createSession()).handle(
      request('GET_FILL_DATA', { credentialId: 'missing', origin: 'https://example.com' })
    )
    expect(response.error?.code).toBe('E_NOT_FOUND')
  })

  it('origin 与凭据站点不匹配时拒绝返回数据', async () => {
    const response = await createBridge(createSession()).handle(
      request('GET_FILL_DATA', { credentialId: 'c1', origin: 'https://unknown.test' })
    )
    expect(response.error?.code).toBe('E_INVALID_MESSAGE')
    expect(response.data).toBeUndefined()
    expect(JSON.stringify(response)).not.toContain('password-secret')
  })

  it('仿冒域名不能命中凭据', async () => {
    const response = await createBridge(createSession()).handle(
      request('GET_FILL_DATA', { credentialId: 'c1', origin: 'https://example.com.evil.test' })
    )
    expect(response.error?.code).toBe('E_INVALID_MESSAGE')
    expect(JSON.stringify(response)).not.toContain('password-secret')
  })

  it('缺少 origin 返回 E_INVALID_MESSAGE', async () => {
    const response = await createBridge(createSession()).handle(
      request('GET_FILL_DATA', { credentialId: 'c1' })
    )
    expect(response.error?.code).toBe('E_INVALID_MESSAGE')
    expect(JSON.stringify(response)).not.toContain('password-secret')
  })

  it('锁定态返回 E_LOCKED', async () => {
    const response = await createBridge(createSession({ status: 'locked' })).handle(
      request('GET_FILL_DATA', { credentialId: 'c1' })
    )
    expect(response.error?.code).toBe('E_LOCKED')
  })
})

describe('SAVE_CREDENTIAL', () => {
  const savePayload: SaveCredentialPayload = {
    name: '新站点',
    type: 'website',
    username: 'new@example.test',
    password: '001234',
    url: 'https://new.test',
    tagNames: ['工作']
  }

  function createSavingBridge(
    save: (payload: SaveCredentialPayload) => Promise<SaveCredentialResult>,
    session: SessionService = createSession(),
    maxMessagesPerSecond = 30
  ) {
    return createBrowserBridge({
      session,
      hostVersion: '0.2.0-test',
      maxMessagesPerSecond,
      save
    })
  }

  it('委派给界面并返回保存结果', async () => {
    const save = vi.fn().mockResolvedValue({ outcome: 'created', credentialId: 'c9' })
    const response = await createSavingBridge(save).handle(request('SAVE_CREDENTIAL', savePayload))

    expect(response).toEqual({
      protocolVersion: BRIDGE_PROTOCOL_VERSION,
      requestId: 'req-1',
      ok: true,
      data: { outcome: 'created', credentialId: 'c9' }
    })
    expect(save).toHaveBeenCalledWith(savePayload)
  })

  it('锁定态返回 E_LOCKED 且不委派', async () => {
    const save = vi.fn()
    const response = await createSavingBridge(save, createSession({ status: 'locked' })).handle(
      request('SAVE_CREDENTIAL', savePayload)
    )

    expect(response.error?.code).toBe('E_LOCKED')
    expect(save).not.toHaveBeenCalled()
  })

  it('缺少必填字段返回 E_INVALID_MESSAGE 且不委派', async () => {
    const save = vi.fn()
    const incomplete: Record<string, unknown> = { ...savePayload }
    delete incomplete.password

    const response = await createSavingBridge(save).handle(request('SAVE_CREDENTIAL', incomplete))

    expect(response.error?.code).toBe('E_INVALID_MESSAGE')
    expect(save).not.toHaveBeenCalled()
  })

  it('未知字段返回 E_INVALID_MESSAGE', async () => {
    const response = await createSavingBridge(vi.fn()).handle(
      request('SAVE_CREDENTIAL', { ...savePayload, extra: 'x' })
    )
    expect(response.error?.code).toBe('E_INVALID_MESSAGE')
  })

  it('非法网址返回 E_INVALID_MESSAGE', async () => {
    const response = await createSavingBridge(vi.fn()).handle(
      request('SAVE_CREDENTIAL', { ...savePayload, url: 'javascript:alert(1)' })
    )
    expect(response.error?.code).toBe('E_INVALID_MESSAGE')
  })

  it('未注入 save 时返回 E_APP_BUSY', async () => {
    const response = await createBridge(createSession()).handle(
      request('SAVE_CREDENTIAL', savePayload)
    )
    expect(response.error?.code).toBe('E_APP_BUSY')
  })

  it('界面不可达返回 E_APP_BUSY', async () => {
    const save = vi.fn().mockRejectedValue(new BrowserSaveError('E_APP_BUSY'))
    const response = await createSavingBridge(save).handle(request('SAVE_CREDENTIAL', savePayload))
    expect(response.error?.code).toBe('E_APP_BUSY')
  })

  it('界面超时返回 E_TIMEOUT', async () => {
    const save = vi.fn().mockRejectedValue(new BrowserSaveError('E_TIMEOUT'))
    const response = await createSavingBridge(save).handle(request('SAVE_CREDENTIAL', savePayload))
    expect(response.error?.code).toBe('E_TIMEOUT')
  })

  it('同名冲突返回 E_ACCOUNT_EXISTS', async () => {
    const save = vi.fn().mockRejectedValue(new BrowserSaveError('E_ACCOUNT_EXISTS'))
    const response = await createSavingBridge(save).handle(request('SAVE_CREDENTIAL', savePayload))
    expect(response.error?.code).toBe('E_ACCOUNT_EXISTS')
    expect(response.error?.message).toBe('该站点下已存在相同用户名的账号')
  })

  it('未知异常统一转为 E_INTERNAL', async () => {
    const save = vi.fn().mockRejectedValue(new Error('boom'))
    const response = await createSavingBridge(save).handle(request('SAVE_CREDENTIAL', savePayload))
    expect(response.error?.code).toBe('E_INTERNAL')
  })

  it('限流同样作用于写消息', async () => {
    let now = 0
    const bridge = createBrowserBridge({
      session: createSession(),
      hostVersion: '0.2.0-test',
      maxMessagesPerSecond: 1,
      now: () => now,
      save: vi.fn().mockResolvedValue({ outcome: 'created', credentialId: 'c9' })
    })

    expect((await bridge.handle(request('SAVE_CREDENTIAL', savePayload))).ok).toBe(true)
    expect((await bridge.handle(request('SAVE_CREDENTIAL', savePayload))).error?.code).toBe(
      'E_RATE_LIMITED'
    )

    now = 1_000
    expect((await bridge.handle(request('SAVE_CREDENTIAL', savePayload))).ok).toBe(true)
  })
})

describe('GET_TAGS', () => {
  it('返回标签 id 与名称', async () => {
    const session = createSession({
      payload: {
        ...payload(),
        tags: [
          { id: 't1', name: '工作' },
          { id: 't2', name: '生活' }
        ]
      }
    })

    const response = await createBridge(session).handle(request('GET_TAGS', {}))

    expect(response.data).toEqual({
      tags: [
        { id: 't1', name: '工作' },
        { id: 't2', name: '生活' }
      ]
    })
  })

  it('不返回任何凭据内容', async () => {
    const session = createSession({
      payload: { ...payload(), tags: [{ id: 't1', name: '工作' }] }
    })

    const response = await createBridge(session).handle(request('GET_TAGS', {}))

    const serialized = JSON.stringify(response)
    expect(serialized).not.toContain('password-secret')
    expect(serialized).not.toContain('user@example.test')
  })

  it('锁定态返回 E_LOCKED', async () => {
    const response = await createBridge(createSession({ status: 'locked' })).handle(
      request('GET_TAGS', {})
    )
    expect(response.error?.code).toBe('E_LOCKED')
  })

  it('payload 含未知字段返回 E_INVALID_MESSAGE', async () => {
    const response = await createBridge(createSession()).handle(request('GET_TAGS', { extra: 1 }))
    expect(response.error?.code).toBe('E_INVALID_MESSAGE')
  })
})
