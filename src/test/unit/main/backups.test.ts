import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Credential, VaultPayload } from '@shared/types/vault'
import {
  VAULT_BACKUP_KEEP,
  createBackup,
  listBackups,
  restoreBackup,
  verifyBackup
} from '../../../main/services/backups'
import { createVaultContainer } from '../../../main/services/crypto'
import { VaultError } from '../../../main/services/errors'
import { SessionService } from '../../../main/services/session'
import { createVaultFile, unlockVaultFile } from '../../../main/services/vault-file'

const FAST_KDF = { n: 16384, r: 8, p: 1 }
const PASSWORD = 'correct horse battery staple'
const NAME = '备份测试库'
const NOW = '2026-12-24T00:00:00.000Z'

function credential(name: string): Credential {
  return {
    id: randomUUID(),
    name,
    type: 'website',
    url: 'https://example.test',
    typeFields: {},
    imageId: null,
    tagIds: [],
    notes: '',
    favorite: false,
    pinned: false,
    items: [
      {
        passwordHistory: [],
        id: randomUUID(),
        name: '主号',
        username: 'user@example.test',
        password: 'secret-123',
        notes: '',
        isDefault: true,
        createdAt: NOW,
        updatedAt: NOW
      }
    ],
    createdAt: NOW,
    updatedAt: NOW,
    lastUsedAt: null
  }
}

function payloadWith(vault: VaultPayload, credentials: Credential[]): VaultPayload {
  return { ...vault, credentials }
}

/** 体积足够大的凭据：让加密后的文件跨越多个比较块。 */
function bulkingCredential(index: number): Credential {
  const notes = Array.from({ length: 7 }, () => randomBytes(1024).toString('base64')).join('\n')
  return { ...credential(`大块站点 ${index}`), notes }
}

async function writePayload(path: string, payload: VaultPayload): Promise<void> {
  const created = await createVaultContainer({
    payload,
    password: PASSWORD,
    appVersion: '0.1.0-test',
    kdf: FAST_KDF,
    vaultId: payload.vault.id
  })
  try {
    await fs.writeFile(path, created.bytes)
  } finally {
    created.dek.fill(0)
  }
}

let directory: string
let vaultPath: string

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'keynest-backups-'))
  vaultPath = join(directory, 'test.vault')
  const created = await createVaultFile({
    path: vaultPath,
    name: NAME,
    password: PASSWORD,
    autoLockMinutes: 15,
    appVersion: '0.1.0-test',
    kdf: FAST_KDF
  })
  created.dek.fill(0)
})

afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true })
})

describe('createBackup', () => {
  it('在密码库同目录生成 backup 文件', async () => {
    const info = await createBackup(vaultPath, new Date(2026, 11, 24, 10, 0, 0))

    expect(info.path).toBe(join(directory, 'test.backup-20261224100000000.vault'))
    expect(info.size).toBeGreaterThan(0)
    expect(info.relation).toBe('identical')
    expect(await fs.stat(info.path)).toMatchObject({ size: info.size })
  })

  it('保留最近 5 份，超出删除最旧', async () => {
    for (let index = 0; index < 7; index += 1) {
      await createBackup(vaultPath, new Date(2026, 0, 1, 10, index, 0))
    }

    const backups = await listBackups(vaultPath)
    expect(backups).toHaveLength(VAULT_BACKUP_KEEP)
    expect(backups[0]?.path).toContain('20260101100600000')
    expect(backups.some((backup) => backup.path.includes('20260101100000000'))).toBe(false)
  })

  it('源文件缺失时返回 E_SAVE_FAILED 且不影响其他文件', async () => {
    await expect(createBackup(join(directory, 'missing.vault'))).rejects.toMatchObject({
      code: 'E_SAVE_FAILED'
    })
    expect(await fs.readFile(vaultPath)).toHaveLength(await (await fs.stat(vaultPath)).size)
  })
})

describe('listBackups', () => {
  it('按时间倒序并忽略非备份文件', async () => {
    await createBackup(vaultPath, new Date('2026-12-20T10:00:00.000Z'))
    await createBackup(vaultPath, new Date('2026-12-24T10:00:00.000Z'))
    await fs.writeFile(join(directory, 'test.pre-import-20261224100000000.vault'), 'x')

    const backups = await listBackups(vaultPath)
    expect(backups.map((backup) => backup.createdAt)).toEqual([
      '2026-12-24T10:00:00.000Z',
      '2026-12-20T10:00:00.000Z'
    ])
  })

  it('目录不存在时返回空数组', async () => {
    expect(await listBackups(join(directory, 'nope', 'test.vault'))).toEqual([])
  })
})

describe('listBackups 的关系判定', () => {
  it('备份之后密码库未保存：标记为 identical', async () => {
    await createBackup(vaultPath, new Date('2026-12-24T10:00:00.000Z'))

    const backups = await listBackups(vaultPath)
    expect(backups).toHaveLength(1)
    expect(backups[0]?.relation).toBe('identical')
  })

  it('备份之后密码库保存过：标记为 changed', async () => {
    const unlocked = await unlockVaultFile(vaultPath, PASSWORD)
    const payload = payloadWith(unlocked.payload, [credential('备份之后的站点')])
    unlocked.dek.fill(0)

    await createBackup(vaultPath, new Date('2026-12-24T10:00:00.000Z'))
    await writePayload(vaultPath, payload)

    const backups = await listBackups(vaultPath)
    expect(backups).toHaveLength(1)
    expect(backups[0]?.relation).toBe('changed')
  })

  it('大小相同但内容不同同样标记为 changed', async () => {
    const backup = await createBackup(vaultPath, new Date('2026-12-24T10:00:00.000Z'))
    const bytes = await fs.readFile(backup.path)
    bytes[bytes.length - 1] ^= 0xff
    await fs.writeFile(backup.path, bytes)

    const backups = await listBackups(vaultPath)
    expect(backups[0]?.relation).toBe('changed')
  })

  it('来自其他密码库的备份标记为 foreign', async () => {
    const otherDirectory = join(directory, 'other')
    await fs.mkdir(otherDirectory)
    const otherVaultPath = join(otherDirectory, 'test.vault')
    const other = await createVaultFile({
      path: otherVaultPath,
      name: '另一个库',
      password: PASSWORD,
      autoLockMinutes: 15,
      appVersion: '0.1.0-test',
      kdf: FAST_KDF
    })
    other.dek.fill(0)
    const otherBackup = await createBackup(otherVaultPath, new Date('2026-12-24T10:00:00.000Z'))

    // 把其他库的同名备份放进当前库目录，模拟混入的备份文件。
    await fs.copyFile(otherBackup.path, join(directory, 'test.backup-20261224100000000.vault'))

    const backups = await listBackups(vaultPath)
    expect(backups).toHaveLength(1)
    expect(backups[0]?.relation).toBe('foreign')
  })

  it('备份头部损坏时标记为 unknown，且不影响其余备份', async () => {
    const broken = await createBackup(vaultPath, new Date('2026-12-24T10:00:00.000Z'))
    const bytes = await fs.readFile(broken.path)
    bytes.write('XXXX', 0, 'ascii')
    await fs.writeFile(broken.path, bytes)
    const intact = await createBackup(vaultPath, new Date('2026-12-24T11:00:00.000Z'))

    const backups = await listBackups(vaultPath)
    expect(backups).toHaveLength(2)
    expect(backups.find((backup) => backup.path === broken.path)?.relation).toBe('unknown')
    expect(backups.find((backup) => backup.path === intact.path)?.relation).toBe('identical')
  })

  it('当前密码库不可读时全部标记为 unknown', async () => {
    await createBackup(vaultPath, new Date('2026-12-24T10:00:00.000Z'))
    await fs.rm(vaultPath)

    const backups = await listBackups(vaultPath)
    expect(backups).toHaveLength(1)
    expect(backups[0]?.relation).toBe('unknown')
  })

  it('跨越多个比较块的相同文件仍判为 identical，尾部不同则判为 changed', async () => {
    const unlocked = await unlockVaultFile(vaultPath, PASSWORD)
    const payload = payloadWith(
      unlocked.payload,
      Array.from({ length: 200 }, (_, index) => bulkingCredential(index))
    )
    unlocked.dek.fill(0)
    await writePayload(vaultPath, payload)
    expect((await fs.stat(vaultPath)).size).toBeGreaterThan(1024 * 1024)

    const backup = await createBackup(vaultPath, new Date('2026-12-24T10:00:00.000Z'))
    expect((await listBackups(vaultPath))[0]?.relation).toBe('identical')

    // 改动最后一块里的一个字节：前面的块全部相同，也必须在块比较中发现差异。
    const bytes = await fs.readFile(backup.path)
    bytes[bytes.length - 1] ^= 0xff
    await fs.writeFile(backup.path, bytes)
    expect((await listBackups(vaultPath))[0]?.relation).toBe('changed')
  })

  it('关系判定不需要主密码，也不改动任何文件', async () => {
    const backup = await createBackup(vaultPath, new Date('2026-12-24T10:00:00.000Z'))
    const vaultBefore = await fs.readFile(vaultPath)
    const backupBefore = await fs.readFile(backup.path)

    await listBackups(vaultPath)

    expect((await fs.readFile(vaultPath)).equals(vaultBefore)).toBe(true)
    expect((await fs.readFile(backup.path)).equals(backupBefore)).toBe(true)
  })
})

describe('verifyBackup', () => {
  it('返回备份时间与统计', async () => {
    const unlocked = await unlockVaultFile(vaultPath, PASSWORD)
    const payload = payloadWith(unlocked.payload, [credential('示例站点')])
    unlocked.dek.fill(0)
    await writePayload(vaultPath, payload)

    const backup = await createBackup(vaultPath, new Date('2026-12-24T10:00:00.000Z'))
    const result = await verifyBackup({ vaultPath, backupPath: backup.path, password: PASSWORD })

    expect(result.createdAt).toBe('2026-12-24T10:00:00.000Z')
    expect(result.stats).toEqual({ credentials: 1, items: 1, images: 0 })
  })

  it('错误密码返回 E_BAD_PASSWORD_OR_CORRUPT', async () => {
    const backup = await createBackup(vaultPath)
    await expect(
      verifyBackup({ vaultPath, backupPath: backup.path, password: 'wrong-password' })
    ).rejects.toMatchObject({ code: 'E_BAD_PASSWORD_OR_CORRUPT' })
  })

  it('文件被篡改时返回 E_BAD_PASSWORD_OR_CORRUPT', async () => {
    const backup = await createBackup(vaultPath)
    const bytes = await fs.readFile(backup.path)
    bytes[bytes.length - 1] ^= 0xff
    await fs.writeFile(backup.path, bytes)

    await expect(
      verifyBackup({ vaultPath, backupPath: backup.path, password: PASSWORD })
    ).rejects.toMatchObject({ code: 'E_BAD_PASSWORD_OR_CORRUPT' })
  })

  it('拒绝非当前密码库目录的备份路径', async () => {
    const other = join(directory, 'other')
    await fs.mkdir(other)
    const backup = await createBackup(vaultPath)

    await expect(
      verifyBackup({
        vaultPath,
        backupPath: join(other, 'test.backup-20261224100000000.vault'),
        password: PASSWORD
      })
    ).rejects.toMatchObject({ code: 'E_INVALID_INPUT' })
    expect(backup.path).toContain('backup-')
  })
})

describe('restoreBackup', () => {
  it('用备份内容替换当前库并重新解锁会话', async () => {
    const session = new SessionService({
      appVersion: '0.1.0-test',
      kdf: FAST_KDF,
      autoLockCheckIntervalMs: 1_000,
      lockWaitMs: 50
    })
    session.bootstrap()
    try {
      const created = await session.create({
        path: vaultPath,
        name: NAME,
        password: PASSWORD,
        autoLockMinutes: 15
      })
      const backupPayload = payloadWith(created.payload, [credential('备份中的站点')])
      await session.save(backupPayload)

      const backup = await createBackup(vaultPath, new Date('2026-12-24T10:00:00.000Z'))

      const laterPayload = payloadWith(created.payload, [credential('后来的站点')])
      await session.save(laterPayload)

      const result = await restoreBackup({
        session,
        vaultPath,
        backupPath: backup.path,
        password: PASSWORD
      })

      expect(result.stats.credentials).toBe(1)
      expect(session.getSession().status).toBe('unlocked')
      const unlocked = await unlockVaultFile(vaultPath, PASSWORD)
      try {
        expect(unlocked.payload.credentials[0]?.name).toBe('备份中的站点')
      } finally {
        unlocked.dek.fill(0)
      }

      const safety = await fs.readdir(directory)
      expect(safety.some((entry) => entry.includes('pre-restore'))).toBe(true)
    } finally {
      await session.dispose()
    }
  })

  it('重新解锁失败时回滚到 pre-restore 备份', async () => {
    const unlocked = await unlockVaultFile(vaultPath, PASSWORD)
    const before = await fs.readFile(vaultPath)
    unlocked.dek.fill(0)

    const backup = await createBackup(vaultPath)
    const failingSession = {
      reloadAfterRestore: async () => {
        throw new VaultError('E_LOCKED')
      }
    } as unknown as SessionService

    await expect(
      restoreBackup({
        session: failingSession,
        vaultPath,
        backupPath: backup.path,
        password: PASSWORD
      })
    ).rejects.toMatchObject({ code: 'E_LOCKED' })

    expect((await fs.readFile(vaultPath)).equals(before)).toBe(true)
  })
})
