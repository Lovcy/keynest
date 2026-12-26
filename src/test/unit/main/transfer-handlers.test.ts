import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTransferHandlers } from '../../../main/ipc/transfer-handlers'
import { grantVaultPath, resetVaultPathGrants } from '../../../main/services/paths'
import { SessionService } from '../../../main/services/session'

const FAST_KDF = { n: 16384, r: 8, p: 1 }
const PASSWORD = 'master-password-123'

let directory: string
let vaultPath: string
let session: SessionService

function handlersFor(target: SessionService) {
  return createTransferHandlers({ session: target, appVersion: '0.1.0-test' })
}

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'keynest-transfer-handlers-'))
  vaultPath = join(directory, 'test.vault')
  resetVaultPathGrants()
  grantVaultPath(vaultPath)
  session = new SessionService({ appVersion: '0.1.0-test', kdf: FAST_KDF })
  session.bootstrap()
  await session.create({
    path: vaultPath,
    name: '导入导出测试库',
    password: PASSWORD,
    autoLockMinutes: 15
  })
})

afterEach(async () => {
  session.dispose()
  resetVaultPathGrants()
  await fs.rm(directory, { recursive: true, force: true })
})

describe('transfer handlers 入参校验', () => {
  it('vault:export 拒绝缺失字段的入参', async () => {
    const handlers = handlersFor(session)
    await expect(handlers.exportVault({ targetPath: vaultPath })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
  })

  it('vault:decrypt-import 拒绝空密码', async () => {
    const handlers = handlersFor(session)
    await expect(handlers.decryptImport({ path: vaultPath, password: '' })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
  })

  it('vault:change-password 拒绝过短新密码', async () => {
    const handlers = handlersFor(session)
    await expect(
      handlers.changePassword({ oldPassword: PASSWORD, newPassword: 'short' })
    ).rejects.toMatchObject({ code: 'E_INVALID_INPUT' })
  })

  it('拒绝未授权路径', async () => {
    const handlers = handlersFor(session)
    const imported = await handlers.decryptImport({ path: vaultPath, password: PASSWORD })
    const roguePath = join(directory, 'rogue.vault')
    await expect(
      handlers.decryptImport({ path: roguePath, password: PASSWORD })
    ).rejects.toMatchObject({ code: 'E_INVALID_INPUT' })
    await expect(
      handlers.exportVault({
        targetPath: roguePath,
        exportPassword: 'export-pass-123',
        passwordMode: 'custom',
        payload: imported.payload
      })
    ).rejects.toMatchObject({ code: 'E_INVALID_INPUT' })
  })

  it('导出成功后写入目标文件', async () => {
    const handlers = handlersFor(session)
    const imported = await handlers.decryptImport({ path: vaultPath, password: PASSWORD })
    const targetPath = join(directory, 'export.vault')
    grantVaultPath(targetPath)

    const result = await handlers.exportVault({
      payload: imported.payload,
      targetPath,
      exportPassword: 'export-pass-123',
      passwordMode: 'custom'
    })

    expect(Number.isNaN(Date.parse(result.exportedAt))).toBe(false)
    expect((await fs.stat(targetPath)).size).toBeGreaterThan(0)
  })

  it('解密导入返回统计', async () => {
    const handlers = handlersFor(session)
    const result = await handlers.decryptImport({ path: vaultPath, password: PASSWORD })
    expect(result.payload.vault.name).toBe('导入导出测试库')
    expect(result.stats).toEqual({ credentials: 0, items: 0, images: 0 })
  })
})

describe('vault:create-safety-backup', () => {
  it('未解锁时返回 E_LOCKED', async () => {
    const locked = new SessionService({ appVersion: '0.1.0-test', kdf: FAST_KDF })
    locked.bootstrap()
    const handlers = handlersFor(locked)
    await expect(handlers.createSafetyBackup()).rejects.toMatchObject({ code: 'E_LOCKED' })
    const entries = await fs.readdir(directory)
    expect(entries.some((entry) => entry.includes('.pre-import-'))).toBe(false)
  })

  it('解锁后创建 pre-import 备份并返回路径', async () => {
    const handlers = handlersFor(session)
    const result = await handlers.createSafetyBackup()
    expect(result.path).toContain('.pre-import-')
    const content = await fs.readFile(result.path as string)
    expect(content.equals(await fs.readFile(vaultPath))).toBe(true)
  })
})

describe('vault:parse-external-import handler', () => {
  const CHROME_CSV =
    'name,url,username,password,note\n示例站点,https://example.com,alice,secret,备注'

  it('拒绝缺失 path 的入参', async () => {
    const handlers = handlersFor(session)
    await expect(handlers.parseExternalImport({})).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
  })

  it('拒绝未授权路径', async () => {
    const handlers = handlersFor(session)
    const roguePath = join(directory, 'rogue.csv')
    await fs.writeFile(roguePath, CHROME_CSV)
    await expect(handlers.parseExternalImport({ path: roguePath })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
  })

  it('拒绝非 .csv 扩展名', async () => {
    const handlers = handlersFor(session)
    await expect(handlers.parseExternalImport({ path: vaultPath })).rejects.toMatchObject({
      code: 'E_INVALID_INPUT'
    })
  })

  it('解析成功返回 payload、统计与失败清单', async () => {
    const handlers = handlersFor(session)
    const csvPath = join(directory, 'chrome.csv')
    grantVaultPath(csvPath)
    await fs.writeFile(csvPath, `${CHROME_CSV}\n坏行,只有,三列`)

    const result = await handlers.parseExternalImport({ path: csvPath })

    expect(result.payload.credentials).toHaveLength(1)
    expect(result.payload.credentials[0]).toMatchObject({
      name: '示例站点',
      url: 'https://example.com'
    })
    expect(result.stats).toEqual({ credentials: 1, items: 1, images: 0 })
    expect(result.failedRows).toBe(1)
    expect(result.failures).toEqual([{ line: 3, reason: 'E_IMPORT_ROW_FIELDS' }])
  })

  it('不支持的格式返回固定错误', async () => {
    const handlers = handlersFor(session)
    const csvPath = join(directory, 'wrong.csv')
    grantVaultPath(csvPath)
    await fs.writeFile(csvPath, 'foo,bar\n1,2')

    await expect(handlers.parseExternalImport({ path: csvPath })).rejects.toMatchObject({
      code: 'E_IMPORT_UNSUPPORTED_FORMAT'
    })
  })

  it('未解锁时返回 E_LOCKED', async () => {
    const locked = new SessionService({ appVersion: '0.1.0-test', kdf: FAST_KDF })
    locked.bootstrap()
    const handlers = handlersFor(locked)
    const csvPath = join(directory, 'locked.csv')
    grantVaultPath(csvPath)
    await fs.writeFile(csvPath, CHROME_CSV)

    await expect(handlers.parseExternalImport({ path: csvPath })).rejects.toMatchObject({
      code: 'E_LOCKED'
    })
  })
})

describe('vault:change-password handler', () => {
  it('改密成功后保持解锁并返回时间戳', async () => {
    const handlers = handlersFor(session)
    const result = await handlers.changePassword({
      oldPassword: PASSWORD,
      newPassword: 'new-master-password'
    })
    expect(Number.isNaN(Date.parse(result.savedAt))).toBe(false)
    expect(session.getSession().status).toBe('unlocked')
    expect(await fs.readdir(directory)).toEqual(
      expect.arrayContaining([expect.stringContaining('.pre-rekey-')])
    )
  })

  it('旧密码错误时返回 E_BAD_PASSWORD_OR_CORRUPT', async () => {
    const handlers = handlersFor(session)
    await expect(
      handlers.changePassword({ oldPassword: 'wrong-password', newPassword: 'new-master-password' })
    ).rejects.toMatchObject({ code: 'E_BAD_PASSWORD_OR_CORRUPT' })
    expect(session.getSession().status).toBe('unlocked')
  })
})
