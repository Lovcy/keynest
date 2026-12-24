import { describe, expect, it } from 'vitest'
import { BRIDGE_PROTOCOL_VERSION } from '@shared/constants'
import type { VaultPayload } from '@shared/types/vault'
import { createBrowserBridge } from '../../../main/services/browser-bridge'
import type { SessionService } from '../../../main/services/session'

const NOW = '2026-12-24T00:00:00.000Z'

function payload(): VaultPayload {
  return {
    trash: [],
    schemaVersion: 4,
    vault: {
      id: 'vault-1',
      name: '测试密码库',
      createdAt: NOW,
      updatedAt: NOW,
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    categories: [],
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
        categoryId: null,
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
        categoryId: null,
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
  it('PING 返回协议版本、host 版本与运行状态', () => {
    const response = createBridge(createSession()).handle(request('PING'))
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

  it('协议版本不匹配返回 E_PROTOCOL_VERSION', () => {
    const response = createBridge(createSession()).handle(request('PING', undefined, 2))
    expect(response.ok).toBe(false)
    expect(response.error?.code).toBe('E_PROTOCOL_VERSION')
  })

  it('未知消息类型返回 E_UNKNOWN_TYPE', () => {
    const response = createBridge(createSession()).handle(request('DELETE_VAULT'))
    expect(response.error?.code).toBe('E_UNKNOWN_TYPE')
  })

  it('非法信封返回 E_INVALID_MESSAGE 且不带 requestId', () => {
    const response = createBridge(createSession()).handle({ type: 'PING' })
    expect(response.error?.code).toBe('E_INVALID_MESSAGE')
    expect(response.requestId).toBe('')
  })

  it('超过每秒上限返回 E_RATE_LIMITED', () => {
    let now = 0
    const bridge = createBrowserBridge({
      session: createSession(),
      hostVersion: '0.2.0-test',
      maxMessagesPerSecond: 2,
      now: () => now
    })

    expect(bridge.handle(request('PING')).ok).toBe(true)
    expect(bridge.handle(request('PING')).ok).toBe(true)
    expect(bridge.handle(request('PING')).error?.code).toBe('E_RATE_LIMITED')

    now = 1_000
    expect(bridge.handle(request('PING')).ok).toBe(true)
  })
})

describe('GET_VAULT_STATUS', () => {
  it('返回会话状态与密码库名称，不含文件路径', () => {
    const response = createBridge(createSession()).handle(request('GET_VAULT_STATUS'))
    expect(response.data).toEqual({ status: 'unlocked', vaultName: '测试密码库' })
    expect(JSON.stringify(response)).not.toContain('C:/vaults/mine.vault')
  })

  it('锁定态返回 locked', () => {
    const response = createBridge(createSession({ status: 'locked' })).handle(
      request('GET_VAULT_STATUS')
    )
    expect(response.data).toEqual({ status: 'locked', vaultName: '测试密码库' })
  })
})

describe('GET_MATCHES', () => {
  it('只返回匹配当前站点的凭据摘要', () => {
    const response = createBridge(createSession()).handle(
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
          itemCount: 1
        }
      ]
    })
  })

  it('摘要不含密码、备注与密码历史', () => {
    const response = createBridge(createSession()).handle(
      request('GET_MATCHES', { origin: 'https://example.com' })
    )
    const serialized = JSON.stringify(response)
    expect(serialized).not.toContain('password-secret')
    expect(serialized).not.toContain('notes-secret')
    expect(serialized).not.toContain('passwordHistory')
  })

  it('锁定态返回 E_LOCKED', () => {
    const response = createBridge(createSession({ status: 'locked' })).handle(
      request('GET_MATCHES', { origin: 'https://example.com' })
    )
    expect(response.error?.code).toBe('E_LOCKED')
  })

  it('缺少 origin 返回 E_INVALID_MESSAGE', () => {
    const response = createBridge(createSession()).handle(request('GET_MATCHES', {}))
    expect(response.error?.code).toBe('E_INVALID_MESSAGE')
  })

  it('站点不匹配时返回空列表', () => {
    const response = createBridge(createSession()).handle(
      request('GET_MATCHES', { origin: 'https://unknown.test' })
    )
    expect(response.data).toEqual({ matches: [] })
  })
})

describe('GET_FILL_DATA', () => {
  it('返回选定账号项的用户名与密码', () => {
    const response = createBridge(createSession()).handle(
      request('GET_FILL_DATA', { credentialId: 'c1' })
    )
    expect(response.data).toEqual({
      credentialName: '示例站点',
      itemName: '主号',
      username: 'user@example.test',
      password: 'password-secret'
    })
  })

  it('未知凭据返回 E_NOT_FOUND', () => {
    const response = createBridge(createSession()).handle(
      request('GET_FILL_DATA', { credentialId: 'missing' })
    )
    expect(response.error?.code).toBe('E_NOT_FOUND')
  })

  it('锁定态返回 E_LOCKED', () => {
    const response = createBridge(createSession({ status: 'locked' })).handle(
      request('GET_FILL_DATA', { credentialId: 'c1' })
    )
    expect(response.error?.code).toBe('E_LOCKED')
  })
})
