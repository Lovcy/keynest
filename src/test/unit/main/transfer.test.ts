import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Credential, VaultPayload } from '@shared/types/vault'
import { createVaultContainer } from '../../../main/services/crypto'
import { grantVaultPath, resetVaultPathGrants } from '../../../main/services/paths'
import { SessionService } from '../../../main/services/session'
import {
  decryptImportFile,
  exportVaultFile,
  parseExternalImportFile
} from '../../../main/services/transfer'
import { unlockVaultFile } from '../../../main/services/vault-file'

const FAST_KDF = { n: 16384, r: 8, p: 1 }
const PASSWORD = 'correct horse battery staple'
const NAME = '测试密码库'
const NOW = '2026-12-19T00:00:00.000Z'

function credential(overrides: Partial<Credential> = {}): Credential {
  return {
    id: randomUUID(),
    name: '示例站点',
    type: 'website',
    url: 'https://example.test/login',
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
    lastUsedAt: null,
    ...overrides
  }
}

function payloadWithCredential(): VaultPayload {
  return {
    trash: [],
    schemaVersion: 4,
    vault: {
      id: randomUUID(),
      name: '导入库',
      createdAt: NOW,
      updatedAt: NOW,
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    categories: [],
    tags: [],
    images: {},
    credentials: [credential()]
  }
}

async function writeContainer(
  path: string,
  payload: VaultPayload,
  password: string
): Promise<void> {
  const created = await createVaultContainer({
    payload,
    password,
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
let session: SessionService
let currentPayload: VaultPayload

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'keynest-transfer-'))
  vaultPath = join(directory, 'test.vault')
  resetVaultPathGrants()
  session = new SessionService({
    appVersion: '0.1.0-test',
    kdf: FAST_KDF,
    autoLockCheckIntervalMs: 1_000,
    lockWaitMs: 50
  })
  session.bootstrap()
  grantVaultPath(vaultPath)
  const created = await session.create({
    path: vaultPath,
    name: NAME,
    password: PASSWORD,
    autoLockMinutes: 15
  })
  currentPayload = created.payload
})

afterEach(async () => {
  session.dispose()
  resetVaultPathGrants()
  await fs.rm(directory, { recursive: true, force: true })
})

describe('exportVaultFile', () => {
  it('自定义密码导出后可被打开且不能再用主密码打开', async () => {
    const targetPath = join(directory, 'backup.vault')
    grantVaultPath(targetPath)

    const result = await exportVaultFile({
      session,
      payload: currentPayload,
      targetPath,
      exportPassword: 'export-pass-123',
      passwordMode: 'custom',
      appVersion: '0.1.0-test'
    })

    expect(result.exportedAt).toEqual(expect.any(String))
    const unlocked = await unlockVaultFile(targetPath, 'export-pass-123')
    try {
      expect(unlocked.payload.vault.id).toBe(currentPayload.vault.id)
      expect(unlocked.payload.vault.name).toBe(NAME)
    } finally {
      unlocked.dek.fill(0)
    }
    await expect(unlockVaultFile(targetPath, PASSWORD)).rejects.toMatchObject({
      code: 'E_BAD_PASSWORD_OR_CORRUPT'
    })
  })

  it('导出文件不含回收站内容', async () => {
    const targetPath = join(directory, 'backup-trash.vault')
    grantVaultPath(targetPath)

    await exportVaultFile({
      session,
      payload: {
        ...currentPayload,
        trash: [{ id: randomUUID(), credential: credential({ id: randomUUID() }), deletedAt: NOW }]
      },
      targetPath,
      exportPassword: 'export-pass-123',
      passwordMode: 'custom',
      appVersion: '0.1.0-test'
    })

    const unlocked = await unlockVaultFile(targetPath, 'export-pass-123')
    try {
      expect(unlocked.payload.trash).toEqual([])
      expect(unlocked.payload.credentials).toHaveLength(currentPayload.credentials.length)
    } finally {
      unlocked.dek.fill(0)
    }
  })

  it('主密码模式需要重新输入正确主密码', async () => {
    const targetPath = join(directory, 'backup-master.vault')
    grantVaultPath(targetPath)

    await exportVaultFile({
      session,
      payload: currentPayload,
      targetPath,
      exportPassword: PASSWORD,
      passwordMode: 'master',
      appVersion: '0.1.0-test'
    })
    const unlocked = await unlockVaultFile(targetPath, PASSWORD)
    unlocked.dek.fill(0)

    const wrongTarget = join(directory, 'backup-wrong.vault')
    grantVaultPath(wrongTarget)
    await expect(
      exportVaultFile({
        session,
        payload: currentPayload,
        targetPath: wrongTarget,
        exportPassword: 'wrong-password',
        passwordMode: 'master',
        appVersion: '0.1.0-test'
      })
    ).rejects.toMatchObject({ code: 'E_BAD_PASSWORD_OR_CORRUPT' })
  })

  it('拒绝短密码、未授权路径、当前文件与锁定状态', async () => {
    await expect(
      exportVaultFile({
        session,
        payload: currentPayload,
        targetPath: join(directory, 'short.vault'),
        exportPassword: 'short',
        passwordMode: 'custom',
        appVersion: '0.1.0-test'
      })
    ).rejects.toMatchObject({ code: 'E_INVALID_INPUT' })

    const unauthorized = join(directory, 'unauthorized.vault')
    await expect(
      exportVaultFile({
        session,
        payload: currentPayload,
        targetPath: unauthorized,
        exportPassword: 'export-pass-123',
        passwordMode: 'custom',
        appVersion: '0.1.0-test'
      })
    ).rejects.toMatchObject({ code: 'E_INVALID_INPUT' })

    grantVaultPath(vaultPath)
    await expect(
      exportVaultFile({
        session,
        payload: currentPayload,
        targetPath: vaultPath,
        exportPassword: 'export-pass-123',
        passwordMode: 'custom',
        appVersion: '0.1.0-test'
      })
    ).rejects.toMatchObject({ code: 'E_INVALID_INPUT' })

    await session.lock('manual')
    await expect(
      exportVaultFile({
        session,
        payload: currentPayload,
        targetPath: join(directory, 'locked.vault'),
        exportPassword: 'export-pass-123',
        passwordMode: 'custom',
        appVersion: '0.1.0-test'
      })
    ).rejects.toMatchObject({ code: 'E_LOCKED' })
  })

  it('写入失败返回 E_EXPORT_FAILED 且不留下文件', async () => {
    const missingDirectory = join(directory, 'missing', 'backup.vault')
    grantVaultPath(missingDirectory)

    await expect(
      exportVaultFile({
        session,
        payload: currentPayload,
        targetPath: missingDirectory,
        exportPassword: 'export-pass-123',
        passwordMode: 'custom',
        appVersion: '0.1.0-test'
      })
    ).rejects.toMatchObject({ code: 'E_EXPORT_FAILED' })
    await expect(fs.stat(missingDirectory)).rejects.toMatchObject({ code: 'ENOENT' })
  })
})

describe('decryptImportFile', () => {
  it('返回 payload 与统计信息', async () => {
    const importPath = join(directory, 'import.vault')
    await writeContainer(importPath, payloadWithCredential(), 'import-pass-123')
    grantVaultPath(importPath)

    const result = await decryptImportFile({
      session,
      path: importPath,
      password: 'import-pass-123'
    })
    expect(result.payload.vault.name).toBe('导入库')
    expect(result.stats).toEqual({ credentials: 1, items: 1, images: 0 })
  })

  it('导入忽略文件中的回收站内容', async () => {
    const importPath = join(directory, 'import-trash.vault')
    const incoming = payloadWithCredential()
    await writeContainer(
      importPath,
      {
        ...incoming,
        trash: [{ id: randomUUID(), credential: credential({ id: randomUUID() }), deletedAt: NOW }]
      },
      'import-pass-123'
    )
    grantVaultPath(importPath)

    const result = await decryptImportFile({
      session,
      path: importPath,
      password: 'import-pass-123'
    })
    expect(result.payload.trash).toEqual([])
    expect(result.stats).toEqual({ credentials: 1, items: 1, images: 0 })
  })

  it('错误密码、损坏文件与高版本被拒绝', async () => {
    const importPath = join(directory, 'import.vault')
    await writeContainer(importPath, payloadWithCredential(), 'import-pass-123')
    grantVaultPath(importPath)

    await expect(
      decryptImportFile({ session, path: importPath, password: 'wrong-password' })
    ).rejects.toMatchObject({ code: 'E_BAD_PASSWORD_OR_CORRUPT' })

    const brokenPath = join(directory, 'broken.vault')
    await fs.writeFile(brokenPath, Buffer.from('PWVB-not-a-vault'))
    grantVaultPath(brokenPath)
    await expect(
      decryptImportFile({ session, path: brokenPath, password: 'x' })
    ).rejects.toMatchObject({ code: 'E_FILE_CORRUPT' })

    const highVersionPath = join(directory, 'high-version.vault')
    const bytes = await fs.readFile(importPath)
    bytes.writeUInt16BE(2, 4)
    await fs.writeFile(highVersionPath, bytes)
    grantVaultPath(highVersionPath)
    await expect(
      decryptImportFile({ session, path: highVersionPath, password: 'import-pass-123' })
    ).rejects.toMatchObject({ code: 'E_UNSUPPORTED_VERSION' })
  })

  it('未授权路径与非法图片被拒绝', async () => {
    const importPath = join(directory, 'import.vault')
    await writeContainer(importPath, payloadWithCredential(), 'import-pass-123')
    await expect(
      decryptImportFile({ session, path: importPath, password: 'import-pass-123' })
    ).rejects.toMatchObject({ code: 'E_INVALID_INPUT' })

    const badImage = payloadWithCredential()
    const hash = createHash('sha256').update('not-an-image').digest('hex')
    badImage.images[hash] = {
      id: hash,
      mime: 'image/png',
      size: 3,
      sha256: hash,
      data: Buffer.from('not-an-image').toString('base64'),
      createdAt: NOW
    }
    badImage.credentials[0].imageId = hash
    const badImagePath = join(directory, 'bad-image.vault')
    await writeContainer(badImagePath, badImage, 'import-pass-123')
    grantVaultPath(badImagePath)
    await expect(
      decryptImportFile({ session, path: badImagePath, password: 'import-pass-123' })
    ).rejects.toMatchObject({ code: 'E_INVALID_PAYLOAD' })
  })

  it('锁定状态拒绝解密导入', async () => {
    const importPath = join(directory, 'import.vault')
    await writeContainer(importPath, payloadWithCredential(), 'import-pass-123')
    grantVaultPath(importPath)
    await session.lock('manual')

    await expect(
      decryptImportFile({ session, path: importPath, password: 'import-pass-123' })
    ).rejects.toMatchObject({ code: 'E_LOCKED' })
  })
})

describe('parseExternalImportFile', () => {
  const CHROME_CSV =
    'name,url,username,password,note\n示例站点,https://example.com,alice,secret,工作账号'

  async function writeCsv(name: string, content: string): Promise<string> {
    const path = join(directory, name)
    await fs.writeFile(path, content)
    grantVaultPath(path)
    return path
  }

  it('解析 CSV 并返回规范化凭据与统计', async () => {
    const path = await writeCsv('chrome.csv', CHROME_CSV)

    const result = await parseExternalImportFile({ session, path })

    expect(result.payload.credentials).toHaveLength(1)
    expect(result.payload.credentials[0]).toMatchObject({
      name: '示例站点',
      type: 'website',
      url: 'https://example.com',
      notes: '工作账号'
    })
    expect(result.payload.credentials[0]?.items[0]).toMatchObject({
      username: 'alice',
      password: 'secret',
      isDefault: true
    })
    expect(result.stats).toEqual({ credentials: 1, items: 1, images: 0 })
    expect(result.failures).toEqual([])
    expect(result.failedRows).toBe(0)
  })

  it('部分行失败时返回成功行与失败清单', async () => {
    const path = await writeCsv('mixed.csv', `${CHROME_CSV}\n坏行,只有,三列`)

    const result = await parseExternalImportFile({ session, path })

    expect(result.payload.credentials).toHaveLength(1)
    expect(result.failedRows).toBe(1)
    expect(result.failures).toEqual([{ line: 3, reason: 'E_IMPORT_ROW_FIELDS' }])
  })

  it('全部行失败时返回空 payload 并保留失败清单', async () => {
    const header = CHROME_CSV.split('\n')[0]
    const path = await writeCsv('all-bad.csv', `${header}\n坏行,只有,三列\n也坏,只有,三列`)

    const result = await parseExternalImportFile({ session, path })

    expect(result.payload.credentials).toEqual([])
    expect(result.failedRows).toBe(2)
    expect(result.failures).toEqual([
      { line: 2, reason: 'E_IMPORT_ROW_FIELDS' },
      { line: 3, reason: 'E_IMPORT_ROW_FIELDS' }
    ])
  })

  it('缺少必填列返回不支持的格式', async () => {
    const path = await writeCsv('wrong.csv', 'foo,bar\n1,2')
    await expect(parseExternalImportFile({ session, path })).rejects.toMatchObject({
      code: 'E_IMPORT_UNSUPPORTED_FORMAT'
    })
  })

  it('空文件返回空 payload，由渲染进程提示没有可导入数据', async () => {
    const path = await writeCsv('empty.csv', '')

    const result = await parseExternalImportFile({ session, path })

    expect(result.payload.credentials).toEqual([])
    expect(result.failedRows).toBe(0)
  })

  it('文件不存在返回读取失败', async () => {
    const path = join(directory, 'missing.csv')
    grantVaultPath(path)
    await expect(parseExternalImportFile({ session, path })).rejects.toMatchObject({
      code: 'E_IMPORT_READ_FAILED'
    })
  })

  it('拒绝未授权路径', async () => {
    const path = join(directory, 'rogue.csv')
    await fs.writeFile(path, CHROME_CSV)
    await expect(parseExternalImportFile({ session, path })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
  })

  it('拒绝非 .csv 扩展名', async () => {
    await expect(parseExternalImportFile({ session, path: vaultPath })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
  })

  it('锁定状态拒绝解析', async () => {
    const path = await writeCsv('locked.csv', CHROME_CSV)
    await session.lock('manual')
    await expect(parseExternalImportFile({ session, path })).rejects.toMatchObject({
      code: 'E_LOCKED'
    })
  })

  it('解析不产生临时文件', async () => {
    const before = (await fs.readdir(directory)).sort()
    const path = await writeCsv('chrome.csv', CHROME_CSV)
    await parseExternalImportFile({ session, path })
    const after = (await fs.readdir(directory)).sort()
    expect(after).toEqual([...before, 'chrome.csv'].sort())
  })
})
