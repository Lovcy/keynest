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
    schemaVersion: 5,
    vault: {
      id: randomUUID(),
      name: '导入库',
      createdAt: NOW,
      updatedAt: NOW,
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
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

  it('拒绝导出到清单中另一个已知密码库，且不覆盖该文件', async () => {
    const otherVault = join(directory, 'other.vault')
    grantVaultPath(otherVault)
    await writeContainer(otherVault, payloadWithCredential(), 'other-pass-123')
    const before = await fs.readFile(otherVault)

    await expect(
      exportVaultFile({
        session,
        payload: currentPayload,
        targetPath: otherVault,
        exportPassword: 'export-pass-123',
        passwordMode: 'custom',
        appVersion: '0.1.0-test',
        isKnownVaultPath: (path) => path.toLowerCase() === otherVault.toLowerCase()
      })
    ).rejects.toMatchObject({ code: 'E_INVALID_INPUT' })

    expect(await fs.readFile(otherVault)).toEqual(before)
  })

  it('拒绝导出到大小写不同的已知密码库路径', async () => {
    const otherVault = join(directory, 'cased.vault')
    grantVaultPath(otherVault)
    await writeContainer(otherVault, payloadWithCredential(), 'other-pass-123')
    const before = await fs.readFile(otherVault)

    await expect(
      exportVaultFile({
        session,
        payload: currentPayload,
        targetPath: otherVault,
        exportPassword: 'export-pass-123',
        passwordMode: 'custom',
        appVersion: '0.1.0-test',
        isKnownVaultPath: (path) => path.toUpperCase() === otherVault.toUpperCase()
      })
    ).rejects.toMatchObject({ code: 'E_INVALID_INPUT' })

    expect(await fs.readFile(otherVault)).toEqual(before)
  })

  it('导出到新路径时不做额外拦截', async () => {
    const targetPath = join(directory, 'fresh-export.vault')
    grantVaultPath(targetPath)

    await exportVaultFile({
      session,
      payload: currentPayload,
      targetPath,
      exportPassword: 'export-pass-123',
      passwordMode: 'custom',
      appVersion: '0.1.0-test',
      isKnownVaultPath: () => false
    })

    const unlocked = await unlockVaultFile(targetPath, 'export-pass-123')
    unlocked.dek.fill(0)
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
  const LASTPASS_CSV =
    'url,username,password,extra,name,grouping,fav\nhttps://example.com,alice,secret,备注,示例站点,工作,1'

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

  it('拒绝非 .csv 扩展名并提示不支持的格式', async () => {
    // 原生格式（.kdbx / .1pux）走同一条路径：不读取文件，直接给出「先导出为 CSV」的提示。
    await expect(parseExternalImportFile({ session, path: vaultPath })).rejects.toMatchObject({
      code: 'E_IMPORT_UNSUPPORTED_FORMAT'
    })
  })

  it('拒绝 .kdbx 与 .1pux 原生格式', async () => {
    for (const name of ['keepass.kdbx', 'onepassword.1pux']) {
      const path = join(directory, name)
      await fs.writeFile(path, 'not-a-csv')
      grantVaultPath(path)
      await expect(parseExternalImportFile({ session, path })).rejects.toMatchObject({
        code: 'E_IMPORT_UNSUPPORTED_FORMAT'
      })
    }
  })

  it('手选来源透传到解析结果并标记为覆盖', async () => {
    const path = await writeCsv('lastpass.csv', LASTPASS_CSV)
    // LastPass 的 CSV 会被自动识别为 lastpass；手选 firefox 后应按 firefox 映射。
    const result = await parseExternalImportFile({ session, path, source: 'firefox' })
    expect(result.source).toBe('firefox')
    expect(result.sourceOverridden).toBe(true)
  })

  it('手选来源与自动识别一致时不标记为覆盖', async () => {
    const path = await writeCsv('lastpass-auto.csv', LASTPASS_CSV)
    const result = await parseExternalImportFile({ session, path, source: 'lastpass' })
    expect(result.source).toBe('lastpass')
    expect(result.sourceOverridden).toBe(false)
  })

  it('自动识别时 sourceOverridden 为 false', async () => {
    const path = await writeCsv('chrome-auto.csv', CHROME_CSV)
    const result = await parseExternalImportFile({ session, path })
    expect(result.source).toBe('chrome')
    expect(result.sourceOverridden).toBe(false)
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

/** 1×1 PNG，仅用于让 MIME 嗅探通过，不做真实解码。 */
const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415408d763f8cfc000000301010018dd8db00000000049454e44ae426082',
  'hex'
)

const TEMPLATE_HEADER = '名称,网址,用户名,密码,备注,标签,图标'

describe('导入模板的图标列', () => {
  async function writeIcon(name: string, bytes: Buffer): Promise<void> {
    await fs.writeFile(join(directory, name), bytes)
  }

  async function writeCsv(name: string, content: string): Promise<string> {
    const path = join(directory, name)
    await fs.writeFile(path, content)
    grantVaultPath(path)
    return path
  }

  it('读取同目录图片并挂到凭据上', async () => {
    await writeIcon('logo.png', TINY_PNG)
    const path = await writeCsv(
      'with-icon.csv',
      `${TEMPLATE_HEADER}\n示例站点,https://example.com,alice,secret,备注,工作,logo.png`
    )

    const result = await parseExternalImportFile({ session, path })

    expect(result.imageFailures).toEqual([])
    expect(Object.keys(result.payload.images)).toHaveLength(1)
    const asset = Object.values(result.payload.images)[0]
    expect(asset).toMatchObject({ mime: 'image/png', size: TINY_PNG.byteLength })
    expect(result.payload.credentials[0]?.imageId).toBe(asset?.id)
    expect(result.payload.credentials[0]?.tagIds).toHaveLength(1)
  })

  it('图标文件缺失时跳过图标但照常导入凭据', async () => {
    const path = await writeCsv(
      'missing-icon.csv',
      `${TEMPLATE_HEADER}\n示例站点,https://example.com,alice,secret,,,missing.png`
    )

    const result = await parseExternalImportFile({ session, path })

    expect(result.payload.credentials).toHaveLength(1)
    expect(result.payload.credentials[0]?.imageId).toBeNull()
    expect(result.payload.images).toEqual({})
    expect(result.imageFailures).toEqual([{ line: 2, reason: 'E_IMPORT_ICON_SKIPPED' }])
  })

  it('图标列含路径分隔符时跳过，不读取 CSV 目录以外的文件', async () => {
    // CSV 放在子目录里，图标路径试图跳到父目录。
    const child = join(directory, 'child')
    await fs.mkdir(child)
    await writeIcon('secret.png', TINY_PNG)
    const path = join(child, 'traversal.csv')
    await fs.writeFile(
      path,
      `${TEMPLATE_HEADER}\n示例站点,https://example.com,alice,secret,,,../secret.png\n`
    )
    grantVaultPath(path)

    const result = await parseExternalImportFile({ session, path })

    expect(result.payload.credentials[0]?.imageId).toBeNull()
    expect(result.imageFailures).toEqual([{ line: 2, reason: 'E_IMPORT_ICON_SKIPPED' }])
  })

  it('绝对路径图标被跳过', async () => {
    await writeIcon('secret.png', TINY_PNG)
    const absolute = join(directory, 'secret.png')
    const path = await writeCsv(
      'absolute.csv',
      `${TEMPLATE_HEADER}\n示例站点,https://example.com,alice,secret,,,${absolute}`
    )

    const result = await parseExternalImportFile({ session, path })

    expect(result.payload.credentials[0]?.imageId).toBeNull()
    expect(result.imageFailures).toHaveLength(1)
  })

  it('非图片内容即使扩展名是 .png 也跳过', async () => {
    await writeIcon('fake.png', Buffer.from('not an image'))
    const path = await writeCsv(
      'fake-icon.csv',
      `${TEMPLATE_HEADER}\n示例站点,https://example.com,alice,secret,,,fake.png`
    )

    const result = await parseExternalImportFile({ session, path })

    expect(result.payload.credentials[0]?.imageId).toBeNull()
    expect(result.imageFailures).toEqual([{ line: 2, reason: 'E_IMPORT_ICON_SKIPPED' }])
  })

  it('多个凭据引用同一图标时只存一份图片', async () => {
    await writeIcon('shared.png', TINY_PNG)
    const path = await writeCsv(
      'shared-icon.csv',
      `${TEMPLATE_HEADER}\n站点A,https://a.example.com,alice,secret,,,shared.png\n站点B,https://b.example.com,bob,secret,,,shared.png`
    )

    const result = await parseExternalImportFile({ session, path })

    expect(result.payload.credentials).toHaveLength(2)
    expect(Object.keys(result.payload.images)).toHaveLength(1)
    expect(result.payload.credentials[0]?.imageId).toBe(result.payload.credentials[1]?.imageId)
  })

  it('Excel 嵌入单元格的图片公式给出专门提示', async () => {
    const path = await writeCsv(
      'dispimg.csv',
      `${TEMPLATE_HEADER}\n示例站点,https://example.com,alice,secret,,,"=DISPIMG(""ID_ABC123"",1)"`
    )

    const result = await parseExternalImportFile({ session, path })

    expect(result.payload.credentials).toHaveLength(1)
    expect(result.payload.credentials[0]?.imageId).toBeNull()
    expect(result.imageFailures).toEqual([{ line: 2, reason: 'E_IMPORT_ICON_EMBEDDED' }])
  })

  it('GB18030 编码的 CSV 照常解析（Excel 中文 Windows 另存格式）', async () => {
    // 表头为 GB18030 字节的「名称,网址,用户名,密码,备注,标签,图标」，数据行用纯 ASCII。
    const path = join(directory, 'gbk.csv')
    await fs.writeFile(
      path,
      Buffer.concat([
        Buffer.from(
          'c3fbb3c62ccdf8d6b72cd3c3bba7c3fb2cc3dcc2eb2cb1b8d7a22cb1eac7a92ccdbcb1ea',
          'hex'
        ),
        Buffer.from('\r\nE2E GBK,https://gbk.example.com,alice,secret,,,\r\n')
      ])
    )
    grantVaultPath(path)

    const result = await parseExternalImportFile({ session, path })

    expect(result.source).toBe('keynest')
    expect(result.payload.credentials).toHaveLength(1)
    expect(result.payload.credentials[0]?.name).toBe('E2E GBK')
    expect(result.payload.credentials[0]?.items[0]?.username).toBe('alice')
  })
})
