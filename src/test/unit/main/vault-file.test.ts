import { promises as fs } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Credential, VaultPayload } from '@shared/types/vault'
import {
  createVaultFile,
  openVaultHeader,
  rekeyVaultFile,
  saveVaultFile,
  unlockVaultFile
} from '../../../main/services/vault-file'
import { lockPathFor } from '../../../main/services/file-lock'

const FAST_KDF = { n: 16384, r: 8, p: 1 }
const PASSWORD = 'correct horse battery staple'
const NAME = '测试密码库'

let directory: string
let vaultPath: string

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'keynest-'))
  vaultPath = join(directory, 'test.vault')
})

afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true })
})

async function createVault() {
  return createVaultFile({
    path: vaultPath,
    name: NAME,
    password: PASSWORD,
    autoLockMinutes: 15,
    appVersion: '0.1.0-test',
    kdf: FAST_KDF
  })
}

describe('创建与打开', () => {
  it('创建后可直接读取 Header，且文件中无业务明文', async () => {
    const created = await createVault()

    expect(created.payload.vault.name).toBe(NAME)
    expect(created.payload.categories).toHaveLength(7)
    expect(created.dek).toHaveLength(32)

    const discovered = await openVaultHeader(vaultPath)
    expect(discovered.header.vaultId).toBe(created.header.vaultId)
    expect(discovered.snapshot.size).toBeGreaterThan(0)

    const bytes = await fs.readFile(vaultPath)
    expect(bytes.includes(Buffer.from(PASSWORD))).toBe(false)
    expect(bytes.includes(Buffer.from(NAME))).toBe(false)
  })

  it('正确密码解锁，错误密码统一失败', async () => {
    await createVault()

    const unlocked = await unlockVaultFile(vaultPath, PASSWORD)
    expect(unlocked.payload.vault.name).toBe(NAME)

    await expect(unlockVaultFile(vaultPath, 'wrong password')).rejects.toMatchObject({
      code: 'E_BAD_PASSWORD_OR_CORRUPT'
    })
  })

  it('打开损坏文件或过高版本时返回设计错误码', async () => {
    await createVault()
    const bytes = await fs.readFile(vaultPath)

    const corrupted = Buffer.from(bytes)
    corrupted[15] ^= 0xff
    await fs.writeFile(vaultPath, corrupted)
    await expect(openVaultHeader(vaultPath)).rejects.toMatchObject({ code: 'E_FILE_CORRUPT' })

    const tooNew = Buffer.from(bytes)
    tooNew.writeUInt16BE(2, 4)
    await fs.writeFile(vaultPath, tooNew)
    await expect(openVaultHeader(vaultPath)).rejects.toMatchObject({
      code: 'E_UNSUPPORTED_VERSION'
    })
  })

  it('不存在的文件返回 E_FILE_NOT_FOUND', async () => {
    await expect(openVaultHeader(join(directory, 'missing.vault'))).rejects.toMatchObject({
      code: 'E_FILE_NOT_FOUND'
    })
  })
})

describe('原子保存', () => {
  it('保存后重新解锁可读到新数据，且临时文件已清理', async () => {
    const created = await createVault()
    const next: VaultPayload = {
      ...created.payload,
      vault: { ...created.payload.vault, name: '改名后的库', revision: 2 }
    }

    const saved = await saveVaultFile({
      path: vaultPath,
      payload: next,
      dek: created.dek,
      header: created.header,
      snapshot: created.snapshot
    })
    expect(saved.snapshot.size).toBeGreaterThan(0)

    const unlocked = await unlockVaultFile(vaultPath, PASSWORD)
    expect(unlocked.payload.vault.name).toBe('改名后的库')
    expect(unlocked.payload.vault.revision).toBe(2)

    const leftovers = (await fs.readdir(directory)).filter((entry) => entry.includes('.tmp-'))
    expect(leftovers).toEqual([])
  })

  it('检测外部修改并拒绝覆盖', async () => {
    const created = await createVault()
    const before = await fs.readFile(vaultPath)

    const future = new Date(Date.now() + 60_000)
    await fs.utimes(vaultPath, future, future)

    await expect(
      saveVaultFile({
        path: vaultPath,
        payload: created.payload,
        dek: created.dek,
        header: created.header,
        snapshot: created.snapshot
      })
    ).rejects.toMatchObject({ code: 'E_FILE_MODIFIED' })

    expect((await fs.readFile(vaultPath)).equals(before)).toBe(true)
  })

  it('目标目录不存在时返回 E_SAVE_FAILED 且不留下文件', async () => {
    const missingPath = join(directory, 'missing', 'test.vault')
    await expect(
      createVaultFile({
        path: missingPath,
        name: NAME,
        password: PASSWORD,
        autoLockMinutes: 15,
        appVersion: '0.1.0-test',
        kdf: FAST_KDF
      })
    ).rejects.toMatchObject({ code: 'E_SAVE_FAILED' })
    await expect(fs.stat(missingPath)).rejects.toMatchObject({ code: 'ENOENT' })
  })
})

describe('跨进程写入锁', () => {
  async function holdLockExternally(): Promise<void> {
    await fs.writeFile(
      lockPathFor(vaultPath),
      JSON.stringify({ pid: process.pid, createdAt: Date.now(), vaultPath })
    )
  }

  it('正常保存后锁文件被释放', async () => {
    const created = await createVault()
    const next: VaultPayload = {
      ...created.payload,
      vault: { ...created.payload.vault, revision: 2 }
    }

    await saveVaultFile({
      path: vaultPath,
      payload: next,
      dek: created.dek,
      header: created.header,
      snapshot: created.snapshot
    })

    await expect(fs.stat(lockPathFor(vaultPath))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('锁被其他进程持有时保存返回 E_FILE_LOCKED 且不覆盖', async () => {
    const created = await createVault()
    await holdLockExternally()
    const before = await fs.readFile(vaultPath)

    await expect(
      saveVaultFile({
        path: vaultPath,
        payload: {
          ...created.payload,
          vault: { ...created.payload.vault, name: '不应写入', revision: 2 }
        },
        dek: created.dek,
        header: created.header,
        snapshot: created.snapshot
      })
    ).rejects.toMatchObject({ code: 'E_FILE_LOCKED' })

    expect((await fs.readFile(vaultPath)).equals(before)).toBe(true)
  })

  it('改密时锁冲突返回 E_FILE_LOCKED 且不覆盖', async () => {
    const created = await createVault()
    await holdLockExternally()
    const before = await fs.readFile(vaultPath)

    await expect(
      rekeyVaultFile({
        path: vaultPath,
        payload: created.payload,
        dek: created.dek,
        header: created.header,
        snapshot: created.snapshot,
        newPassword: 'new password 123',
        appVersion: '0.1.0-test',
        kdf: FAST_KDF
      })
    ).rejects.toMatchObject({ code: 'E_FILE_LOCKED' })

    expect((await fs.readFile(vaultPath)).equals(before)).toBe(true)
  })
})

function makeCredential(overrides: Partial<Credential> = {}): Credential {
  const now = '2026-12-17T00:00:00.000Z'
  const itemId = randomUUID()
  return {
    id: randomUUID(),
    name: '示例凭据',
    type: 'website',
    url: '',
    typeFields: {},
    imageId: null,
    categoryId: null,
    tagIds: [],
    notes: '',
    favorite: false,
    pinned: false,
    items: [
      {
        passwordHistory: [],
        id: itemId,
        name: '主号',
        username: 'user@example.test',
        password: '001234',
        notes: '',
        isDefault: true,
        createdAt: now,
        updatedAt: now
      }
    ],
    createdAt: now,
    updatedAt: now,
    lastUsedAt: null,
    ...overrides
  }
}

describe('保存前数据一致性校验', () => {
  it('悬空引用、双默认项与坏图片都返回 E_INVALID_PAYLOAD 且不覆盖原文件', async () => {
    const created = await createVault()
    const before = await fs.readFile(vaultPath)

    const dangling = {
      ...created.payload,
      vault: { ...created.payload.vault, revision: 2 },
      credentials: [makeCredential({ categoryId: randomUUID() })]
    } satisfies VaultPayload

    const dualDefaultCredential = makeCredential()
    dualDefaultCredential.items.push({
      ...dualDefaultCredential.items[0],
      id: randomUUID(),
      isDefault: true
    })
    const dualDefault = {
      ...created.payload,
      vault: { ...created.payload.vault, revision: 2 },
      credentials: [dualDefaultCredential]
    } satisfies VaultPayload

    const badImageId = 'a'.repeat(64)
    const badImage = {
      id: badImageId,
      mime: 'image/png' as const,
      size: 3,
      sha256: badImageId,
      data: 'AAEC',
      createdAt: '2026-12-17T00:00:00.000Z'
    }
    const invalidImage = {
      ...created.payload,
      vault: { ...created.payload.vault, revision: 2 },
      images: { [badImageId]: badImage },
      credentials: [makeCredential({ imageId: badImageId })]
    } satisfies VaultPayload

    for (const payload of [dangling, dualDefault, invalidImage]) {
      await expect(
        saveVaultFile({
          path: vaultPath,
          payload,
          dek: created.dek,
          header: created.header,
          snapshot: created.snapshot
        })
      ).rejects.toMatchObject({ code: 'E_INVALID_PAYLOAD' })
      expect((await fs.readFile(vaultPath)).equals(before)).toBe(true)
    }

    const leftovers = (await fs.readdir(directory)).filter((entry) => entry.includes('.tmp-'))
    expect(leftovers).toEqual([])
  })
})
