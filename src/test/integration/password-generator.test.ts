import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_PASSWORD_GENERATOR_OPTIONS } from '@shared/password-generator'
import { createActionHandlers } from '../../main/ipc/actions'
import type { ClipboardService } from '../../main/services/clipboard'
import type { SessionService } from '../../main/services/session'
import { createVaultFile } from '../../main/services/vault-file'

const FAST_KDF = { n: 16384, r: 8, p: 1 }

let directory: string
let vaultPath: string

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'keynest-generator-'))
  vaultPath = join(directory, 'test.vault')
})

afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true })
})

describe('密码生成器与密码库隔离', () => {
  it('生成密码不改动密码库文件，也不产生临时文件', async () => {
    await createVaultFile({
      path: vaultPath,
      name: '生成器测试库',
      password: 'generator test password',
      autoLockMinutes: 15,
      appVersion: '0.1.0',
      kdf: FAST_KDF
    })
    const before = await fs.readFile(vaultPath)

    const handlers = createActionHandlers({
      session: {
        getSession: () => ({ status: 'unlocked' as const, filePath: vaultPath, vaultName: null })
      } as unknown as SessionService,
      clipboard: {} as ClipboardService,
      shell: { openExternal: async () => undefined }
    })

    const result = await handlers.generate(DEFAULT_PASSWORD_GENERATOR_OPTIONS)
    const after = await fs.readFile(vaultPath)

    expect(result.value).toHaveLength(DEFAULT_PASSWORD_GENERATOR_OPTIONS.length)
    expect(after).toEqual(before)
    expect(await fs.readdir(directory)).toEqual(['test.vault'])
  })
})
