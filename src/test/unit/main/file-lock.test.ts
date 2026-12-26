import { afterEach, describe, expect, it } from 'vitest'
import {
  acquireVaultLock,
  lockPathFor,
  releaseVaultLock,
  resetVaultLocksForTests,
  type LockFileHandle,
  type VaultLockFileSystem
} from '../../../main/services/file-lock'

class MemoryFileSystem implements VaultLockFileSystem {
  readonly files = new Map<string, string>()

  async openExclusive(path: string): Promise<LockFileHandle | null> {
    if (this.files.has(path)) return null
    this.files.set(path, '')
    return {
      write: async (data: string) => {
        this.files.set(path, data)
      },
      close: async () => undefined
    }
  }

  async readText(path: string): Promise<string | null> {
    return this.files.has(path) ? (this.files.get(path) ?? null) : null
  }

  async remove(path: string): Promise<void> {
    this.files.delete(path)
  }
}

const VAULT_A = 'C:/test/vault-a.vault'
const VAULT_B = 'C:/test/vault-b.vault'

afterEach(() => {
  resetVaultLocksForTests()
})

describe('跨进程文件锁', () => {
  it('获取锁时创建锁文件并写入记录', async () => {
    const fs = new MemoryFileSystem()
    const handle = await acquireVaultLock(VAULT_A, { fs })

    expect(handle.lockPath).toBe(lockPathFor(VAULT_A))
    expect(fs.files.has(handle.lockPath)).toBe(true)
    const record = JSON.parse(fs.files.get(handle.lockPath) ?? '{}') as {
      pid: number
      createdAt: number
      vaultPath: string
    }
    expect(record.pid).toBe(process.pid)
    expect(record.vaultPath).toBe(VAULT_A)
    expect(typeof record.createdAt).toBe('number')
  })

  it('其他进程持有锁时返回 E_FILE_LOCKED', async () => {
    const fs = new MemoryFileSystem()
    fs.files.set(
      lockPathFor(VAULT_A),
      JSON.stringify({ pid: 999_999, createdAt: Date.now(), vaultPath: VAULT_A })
    )

    await expect(
      acquireVaultLock(VAULT_A, { fs, isProcessAlive: () => true })
    ).rejects.toMatchObject({ code: 'E_FILE_LOCKED' })
  })

  it('释放后可重新获取', async () => {
    const fs = new MemoryFileSystem()
    const handle = await acquireVaultLock(VAULT_A, { fs })
    await releaseVaultLock(handle, { fs })

    expect(fs.files.has(handle.lockPath)).toBe(false)
    await expect(acquireVaultLock(VAULT_A, { fs })).resolves.toBeTruthy()
  })

  it('PID 不存在时回收过期锁', async () => {
    const fs = new MemoryFileSystem()
    fs.files.set(
      lockPathFor(VAULT_A),
      JSON.stringify({ pid: 999_999, createdAt: Date.now(), vaultPath: VAULT_A })
    )

    const handle = await acquireVaultLock(VAULT_A, { fs, isProcessAlive: () => false })
    expect(handle.lockPath).toBe(lockPathFor(VAULT_A))
  })

  it('无 PID 且超过阈值时回收过期锁', async () => {
    const fs = new MemoryFileSystem()
    const now = 10_000_000
    fs.files.set(lockPathFor(VAULT_A), JSON.stringify({ createdAt: now - 60_000 }))

    const handle = await acquireVaultLock(VAULT_A, { fs, now: () => now, staleMs: 30_000 })
    expect(handle.lockPath).toBe(lockPathFor(VAULT_A))
  })

  it('无 PID 且未超阈值时视为占用', async () => {
    const fs = new MemoryFileSystem()
    const now = 10_000_000
    fs.files.set(lockPathFor(VAULT_A), JSON.stringify({ createdAt: now - 1_000 }))

    await expect(
      acquireVaultLock(VAULT_A, { fs, now: () => now, staleMs: 30_000 })
    ).rejects.toMatchObject({ code: 'E_FILE_LOCKED' })
  })

  it('不同文件互不阻塞', async () => {
    const fs = new MemoryFileSystem()
    await acquireVaultLock(VAULT_A, { fs })
    await expect(acquireVaultLock(VAULT_B, { fs })).resolves.toBeTruthy()
  })

  it('同进程重入：引用计数归零才删除锁文件', async () => {
    const fs = new MemoryFileSystem()
    const first = await acquireVaultLock(VAULT_A, { fs })
    const second = await acquireVaultLock(VAULT_A, { fs })

    expect(second.lockPath).toBe(first.lockPath)
    await releaseVaultLock(first, { fs })
    expect(fs.files.has(first.lockPath)).toBe(true)
    await releaseVaultLock(second, { fs })
    expect(fs.files.has(first.lockPath)).toBe(false)
  })

  it('重复释放不报错', async () => {
    const fs = new MemoryFileSystem()
    const handle = await acquireVaultLock(VAULT_A, { fs })
    await releaseVaultLock(handle, { fs })
    await expect(releaseVaultLock(handle, { fs })).resolves.toBeUndefined()
  })
})
