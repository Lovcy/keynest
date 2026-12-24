import { createHash, randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bytesToBase64 } from '@shared/images'
import type { VaultPayload } from '@shared/types/vault'
import { SessionService } from '../../main/services/session'

const FAST_KDF = { n: 16384, r: 8, p: 1 }
const PASSWORD = 'correct horse battery staple'
const NAME = '测试密码库'
const PIN = '001234'
const CARD_NUMBER = '00001234'
const HOLDER = '张三'
const USERNAME = 'user@example.test'
const ITEM_NOTES = '账号备注全文'
const CREDENTIAL_NOTES = '凭据备注全文'
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])

let directory: string
let vaultPath: string
let sessions: SessionService[]

async function createSession(): Promise<SessionService> {
  const session = new SessionService({
    appVersion: '0.1.0-test',
    kdf: FAST_KDF,
    autoLockCheckIntervalMs: 1_000,
    lockWaitMs: 50
  })
  sessions.push(session)
  return session
}

function buildPayload(created: VaultPayload): VaultPayload {
  const now = '2026-12-17T00:00:00.000Z'
  const imageId = createHash('sha256').update(PNG_BYTES).digest('hex')
  const categoryId = created.categories[0].id
  const tagId = randomUUID()

  return {
    ...created,
    vault: {
      ...created.vault,
      revision: 2,
      updatedAt: now
    },
    tags: [{ id: tagId, name: '测试标签' }],
    images: {
      [imageId]: {
        id: imageId,
        mime: 'image/png',
        size: PNG_BYTES.byteLength,
        sha256: imageId,
        data: bytesToBase64(PNG_BYTES),
        createdAt: now
      }
    },
    credentials: [
      {
        id: randomUUID(),
        name: '日常储蓄卡',
        type: 'bank-card',
        url: '',
        typeFields: { bankName: '示例银行', cardNumber: CARD_NUMBER, holder: HOLDER },
        imageId,
        categoryId,
        tagIds: [tagId],
        notes: CREDENTIAL_NOTES,
        favorite: true,
        pinned: true,
        items: [
          {
            passwordHistory: [],
            id: randomUUID(),
            name: '主卡',
            username: USERNAME,
            password: PIN,
            notes: ITEM_NOTES,
            isDefault: true,
            createdAt: now,
            updatedAt: now
          }
        ],
        createdAt: now,
        updatedAt: now,
        lastUsedAt: null
      }
    ]
  }
}

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'keynest-credentials-'))
  vaultPath = join(directory, 'test.vault')
  sessions = []
})

afterEach(async () => {
  for (const session of sessions) session.dispose()
  await fs.rm(directory, { recursive: true, force: true })
})

describe('凭据管理集成', () => {
  it('银行卡、PIN、图片、分类标签与备注保存后重开解锁保持一致', async () => {
    const first = await createSession()
    first.bootstrap()
    const created = await first.create({
      path: vaultPath,
      name: NAME,
      password: PASSWORD,
      autoLockMinutes: 0
    })
    const payload = buildPayload(created.payload)

    await expect(first.save(payload)).resolves.toMatchObject({ revision: 2 })
    await first.close()

    const second = await createSession()
    second.bootstrap()
    await second.open(vaultPath)
    const unlocked = await second.unlock(PASSWORD)
    const restored = unlocked.payload

    expect(restored.tags).toHaveLength(1)
    expect(restored.credentials).toHaveLength(1)
    const credential = restored.credentials[0]
    expect(credential).toMatchObject({
      name: '日常储蓄卡',
      type: 'bank-card',
      categoryId: payload.credentials[0].categoryId,
      favorite: true,
      pinned: true,
      notes: CREDENTIAL_NOTES
    })
    expect(credential.typeFields).toEqual({
      bankName: '示例银行',
      cardNumber: CARD_NUMBER,
      holder: HOLDER
    })
    expect(credential.items[0]).toMatchObject({
      username: USERNAME,
      password: PIN,
      notes: ITEM_NOTES,
      isDefault: true
    })
    expect(restored.images[credential.imageId ?? '']).toMatchObject({
      id: credential.imageId,
      mime: 'image/png',
      size: PNG_BYTES.byteLength
    })
    expect(credential.tagIds).toEqual([restored.tags[0].id])
  })

  it('磁盘文件与临时文件中不出现 PIN、卡号、持卡人、用户名或备注明文', async () => {
    const session = await createSession()
    session.bootstrap()
    const created = await session.create({
      path: vaultPath,
      name: NAME,
      password: PASSWORD,
      autoLockMinutes: 0
    })
    await session.save(buildPayload(created.payload))

    const bytes = await fs.readFile(vaultPath)
    const forbidden = [
      PASSWORD,
      PIN,
      CARD_NUMBER,
      HOLDER,
      USERNAME,
      ITEM_NOTES,
      CREDENTIAL_NOTES,
      '示例银行'
    ]
    for (const value of forbidden) {
      expect(bytes.includes(Buffer.from(value, 'utf8'))).toBe(false)
    }

    const entries = await fs.readdir(directory)
    expect(entries.filter((entry) => entry.includes('.tmp-'))).toEqual([])
    expect(entries.filter((entry) => entry.endsWith('.log'))).toEqual([])

    for (const entry of entries.filter((name) => name !== 'test.vault')) {
      const other = await fs.readFile(join(directory, entry))
      for (const value of forbidden) {
        expect(other.includes(Buffer.from(value, 'utf8'))).toBe(false)
      }
    }
  })
})
