import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createVaultFile, openVaultHeader, unlockVaultFile } from '../../main/services/vault-file'

const FAST_KDF = { n: 16384, r: 8, p: 1 }
const PASSWORD = process.env.PW_LEGACY_VAULT_PASSWORD ?? `Legacy-${randomUUID()}`
const NAME = '旧版兼容库'
const fixturePath = process.env.PW_LEGACY_VAULT_PATH
let tempDirectory: string | null = null

afterEach(async () => {
  if (tempDirectory) {
    await fs.rm(tempDirectory, { recursive: true, force: true })
    tempDirectory = null
  }
})

describe('旧版本密码库格式兼容', () => {
  it('appVersion 0.1.0 的容器可由当前容器代码解锁且数据结构不变', async () => {
    let path = fixturePath
    if (!path) {
      tempDirectory = await fs.mkdtemp(join(tmpdir(), 'password-workbench-legacy-'))
      path = join(tempDirectory, 'legacy-0.1.0.vault')
    }

    const created = await createVaultFile({
      path,
      name: NAME,
      password: PASSWORD,
      autoLockMinutes: 15,
      appVersion: '0.1.0',
      kdf: FAST_KDF
    })
    created.dek.fill(0)

    const discovered = await openVaultHeader(path)
    expect(discovered.header.appVersion).toBe('0.1.0')
    expect(discovered.header.containerVersion).toBe(1)

    const unlocked = await unlockVaultFile(path, PASSWORD)
    try {
      expect(unlocked.payload.schemaVersion).toBe(2)
      expect(unlocked.payload.vault.name).toBe(NAME)
      expect(unlocked.payload.vault.settings).toEqual({
        autoLockMinutes: 15,
        clipboardClearSeconds: 30
      })
      expect(unlocked.payload.categories).toHaveLength(7)
    } finally {
      unlocked.dek.fill(0)
    }
  })
})
