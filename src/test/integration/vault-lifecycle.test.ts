import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { VaultPayload } from '@shared/types/vault'
import { SessionService } from '../../main/services/session'
import { openVaultHeader } from '../../main/services/vault-file'

const FAST_KDF = { n: 16384, r: 8, p: 1 }
const PASSWORD = 'correct horse battery staple'
const NAME = '测试密码库'
const RENAMED = '改名后的密码库'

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

function renamePayload(payload: VaultPayload, name: string, revision: number): VaultPayload {
  return {
    ...payload,
    vault: { ...payload.vault, name, revision, updatedAt: new Date().toISOString() }
  }
}

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'keynest-integration-'))
  vaultPath = join(directory, 'test.vault')
  sessions = []
})

afterEach(async () => {
  for (const session of sessions) session.dispose()
  await fs.rm(directory, { recursive: true, force: true })
})

describe('密码库完整生命周期', () => {
  it('创建 → 保存 → 关闭 → 重开 → 解锁 → 数据一致 → 锁定后拒绝保存', async () => {
    const first = await createSession()
    first.bootstrap()
    const created = await first.create({
      path: vaultPath,
      name: NAME,
      password: PASSWORD,
      autoLockMinutes: 15
    })

    const saved = await first.save(renamePayload(created.payload, RENAMED, 2))
    expect(saved.revision).toBe(2)
    await first.close()
    expect(first.getSession().status).toBe('welcome')

    const second = await createSession()
    second.bootstrap()
    const opened = await second.open(vaultPath)
    expect(opened.filePath).toBe(vaultPath)
    expect(second.getSession().status).toBe('locked')

    const unlocked = await second.unlock(PASSWORD)
    expect(unlocked.payload.vault.name).toBe(RENAMED)
    expect(unlocked.payload.vault.revision).toBe(2)

    await second.lock('manual')
    await expect(
      second.save(renamePayload(unlocked.payload, '锁定后不可保存', 3))
    ).rejects.toMatchObject({ code: 'E_LOCKED' })
  })

  it('错误密码与非法保存不会改变原文件', async () => {
    const first = await createSession()
    first.bootstrap()
    const created = await first.create({
      path: vaultPath,
      name: NAME,
      password: PASSWORD,
      autoLockMinutes: 15
    })
    await first.close()

    const second = await createSession()
    second.bootstrap()
    await second.open(vaultPath)

    const before = await fs.readFile(vaultPath)
    await expect(second.unlock('wrong password')).rejects.toMatchObject({
      code: 'E_BAD_PASSWORD_OR_CORRUPT'
    })
    expect((await fs.readFile(vaultPath)).equals(before)).toBe(true)

    await second.unlock(PASSWORD)
    const invalid = {
      ...created.payload,
      vault: { ...created.payload.vault, name: '', revision: 2 }
    } as VaultPayload
    await expect(second.save(invalid)).rejects.toMatchObject({
      code: 'E_INVALID_PAYLOAD'
    })
    expect((await fs.readFile(vaultPath)).equals(before)).toBe(true)
  })

  it('磁盘文件、临时文件与日志中不含业务明文', async () => {
    const session = await createSession()
    session.bootstrap()
    const created = await session.create({
      path: vaultPath,
      name: NAME,
      password: PASSWORD,
      autoLockMinutes: 15
    })
    await session.save(renamePayload(created.payload, RENAMED, 2))

    const header = await openVaultHeader(vaultPath)
    expect(header.header).not.toHaveProperty('name')

    const bytes = await fs.readFile(vaultPath)
    const forbidden = [PASSWORD, NAME, RENAMED, '办公', '财务', '客服', '运营', '开发', '邮箱']
    for (const value of forbidden) {
      expect(bytes.includes(Buffer.from(value, 'utf8'))).toBe(false)
    }

    const entries = await fs.readdir(directory)
    expect(entries.filter((entry) => entry.includes('.tmp-'))).toEqual([])
    expect(entries.filter((entry) => entry.endsWith('.log'))).toEqual([])
  })
})

describe('多密码库隔离', () => {
  const PASSWORD_B = 'second vault passphrase'

  async function createVault(
    session: SessionService,
    path: string,
    name: string,
    password: string
  ) {
    session.bootstrap()
    return session.create({ path, name, password, autoLockMinutes: 15 })
  }

  it('两个库拥有独立的 vaultId 与 salt', async () => {
    const first = await createSession()
    const createdA = await createVault(first, vaultPath, '库 A', PASSWORD)
    await first.close()

    const second = await createSession()
    const pathB = join(directory, 'b.vault')
    await createVault(second, pathB, '库 B', PASSWORD_B)
    await second.close()

    const headerA = (await openVaultHeader(vaultPath)).header
    const headerB = (await openVaultHeader(pathB)).header

    expect(headerA.vaultId).not.toBe(headerB.vaultId)
    expect(headerA.kdf.salt).not.toBe(headerB.kdf.salt)
    expect(createdA.payload.vault.id).toBe(headerA.vaultId)
  })

  it('切换后目标库不包含上一个库的凭据', async () => {
    const first = await createSession()
    const createdA = await createVault(first, vaultPath, '库 A', PASSWORD)
    const credentialA = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'A 的凭据',
      type: 'website' as const,
      url: '',
      typeFields: {},
      imageId: null,
      tagIds: [],
      notes: '',
      favorite: false,
      pinned: false,
      items: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      lastUsedAt: null
    }
    await first.save({
      ...createdA.payload,
      credentials: [credentialA],
      vault: { ...createdA.payload.vault, revision: 2 }
    })
    await first.close()

    const second = await createSession()
    const pathB = join(directory, 'b.vault')
    const createdB = await createVault(second, pathB, '库 B', PASSWORD_B)
    await second.close()

    const third = await createSession()
    await third.open(pathB)
    const unlockedB = await third.unlock(PASSWORD_B)

    expect(unlockedB.payload.vault.id).toBe(createdB.payload.vault.id)
    expect(unlockedB.payload.credentials).toHaveLength(0)
    expect(unlockedB.payload.credentials.some((item) => item.name === 'A 的凭据')).toBe(false)
  })

  it('错误密码只影响当前库', async () => {
    const first = await createSession()
    await createVault(first, vaultPath, '库 A', PASSWORD)
    await first.close()

    const second = await createSession()
    const pathB = join(directory, 'b.vault')
    await createVault(second, pathB, '库 B', PASSWORD_B)
    await second.close()

    const third = await createSession()
    await third.open(pathB)
    await expect(third.unlock(PASSWORD)).rejects.toMatchObject({
      code: 'E_BAD_PASSWORD_OR_CORRUPT'
    })
    expect(third.getSession().status).toBe('locked')

    const fourth = await createSession()
    await fourth.open(vaultPath)
    const unlockedA = await fourth.unlock(PASSWORD)
    expect(unlockedA.payload.vault.name).toBe('库 A')
  })

  it('上一个库的 payload 无法写入新库', async () => {
    const first = await createSession()
    const createdA = await createVault(first, vaultPath, '库 A', PASSWORD)
    await first.close()

    const second = await createSession()
    const pathB = join(directory, 'b.vault')
    await createVault(second, pathB, '库 B', PASSWORD_B)

    await expect(second.save(createdA.payload)).rejects.toMatchObject({
      code: 'E_INVALID_PAYLOAD'
    })

    const third = await createSession()
    await third.open(pathB)
    const unlockedB = await third.unlock(PASSWORD_B)
    expect(unlockedB.payload.credentials).toHaveLength(0)
  })

  it('关闭后重新打开两个库，数据各自独立', async () => {
    const first = await createSession()
    const createdA = await createVault(first, vaultPath, '库 A', PASSWORD)
    await first.save({
      ...createdA.payload,
      vault: { ...createdA.payload.vault, name: '库 A（已改）', revision: 2 }
    })
    await first.close()

    const second = await createSession()
    const pathB = join(directory, 'b.vault')
    await createVault(second, pathB, '库 B', PASSWORD_B)
    await second.close()

    const third = await createSession()
    await third.open(vaultPath)
    const unlockedA = await third.unlock(PASSWORD)
    expect(unlockedA.payload.vault.name).toBe('库 A（已改）')

    const fourth = await createSession()
    await fourth.open(pathB)
    const unlockedB = await fourth.unlock(PASSWORD_B)
    expect(unlockedB.payload.vault.name).toBe('库 B')
  })
})
