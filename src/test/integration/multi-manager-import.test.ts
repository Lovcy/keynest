import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mergePayload } from '@shared/merge'
import type { VaultPayload } from '@shared/types/vault'
import { grantVaultPath } from '../../main/services/paths'
import { SessionService } from '../../main/services/session'
import {
  decryptImportFile,
  exportVaultFile,
  parseExternalImportFile
} from '../../main/services/transfer'

const FAST_KDF = { n: 16384, r: 8, p: 1 }
const PASSWORD = 'correct horse battery staple'
const EXPORT_PASSWORD = 'export-password-123'

const BITWARDEN_CSV =
  'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n' +
  '工作,1,login,Bitwarden 站点,备注,,,https://bw.example.test,alice,secret-bw,JBSWY3DPEHPK3PXP'

const ONEPASSWORD_CSV =
  'Title,Url,Username,Password,OTFAuth,Archive,Tags,Notes\n' +
  '1Password 站点,https://op.example.test,bob,secret-op,OTPSECRET,0,工作,备注'

const LASTPASS_CSV =
  'url,username,password,extra,name,grouping,fav\n' +
  'https://lp.example.test,carol,secret-lp,备注,LastPass 站点,生活,1'

const KEEPASS_CSV =
  'Account,Login Name,Password,Web Site,Comments,Group\n' +
  'KeePass 站点,dave,secret-kp,https://kp.example.test,备注,生活'

const CHROME_CSV =
  'name,url,username,password,note\nChrome 站点,https://ch.example.test,erin,secret-ch,备注'

const FIREFOX_CSV =
  'url,username,password,httpRealm,formActionOrigin,guid,timeCreated,timeLastUsed,timePasswordChanged\n' +
  'https://ff.example.test,frank,secret-ff,,,,,,'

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

async function writeCsv(name: string, content: string): Promise<string> {
  const path = join(directory, name)
  await fs.writeFile(path, content)
  grantVaultPath(path)
  return path
}

async function mergeCsv(session: SessionService, csvPath: string): Promise<VaultPayload> {
  const current = session.getUnlockedPayload()
  if (!current) throw new Error('session not unlocked')
  const parsed = await parseExternalImportFile({ session, path: csvPath })
  const merged = mergePayload(
    current,
    parsed.payload,
    { strategy: 'merge', siteResolutions: {}, accountResolutions: {} },
    () => crypto.randomUUID()
  )
  const saved = await session.save(merged.payload)
  return { ...merged.payload, vault: { ...merged.payload.vault, revision: saved.revision } }
}

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'keynest-import-'))
  vaultPath = join(directory, 'test.vault')
  sessions = []
})

afterEach(async () => {
  for (const session of sessions) session.dispose()
  await fs.rm(directory, { recursive: true, force: true })
})

describe('多密码管理器导入', () => {
  it('六种来源依次导入同一库，数据累加且标签复用', async () => {
    const session = await createSession()
    session.bootstrap()
    await session.create({
      path: vaultPath,
      name: '测试库',
      password: PASSWORD,
      autoLockMinutes: 15
    })

    const csvs = [
      ['bitwarden.csv', BITWARDEN_CSV],
      ['onepassword.csv', ONEPASSWORD_CSV],
      ['lastpass.csv', LASTPASS_CSV],
      ['keepass.csv', KEEPASS_CSV],
      ['chrome.csv', CHROME_CSV],
      ['firefox.csv', FIREFOX_CSV]
    ] as const

    let payload: VaultPayload | null = null
    for (const [name, content] of csvs) {
      payload = await mergeCsv(session, await writeCsv(name, content))
    }

    expect(payload).not.toBeNull()
    expect(payload?.credentials).toHaveLength(6)
    // 「工作」由 Bitwarden 与 1Password 共同产生，「生活」由 LastPass 与 KeePass 共同产生。
    expect(payload?.tags.map((tag) => tag.name).sort()).toEqual(['工作', '生活'])
    expect(payload?.credentials.every((entry) => entry.type === 'website')).toBe(true)
    expect(
      payload?.credentials
        .filter((entry) => entry.favorite)
        .map((entry) => entry.name)
        .sort()
    ).toEqual(['Bitwarden 站点', 'LastPass 站点'])
  })

  it('两次导入同一文件不产生重复凭据', async () => {
    const session = await createSession()
    session.bootstrap()
    await session.create({
      path: vaultPath,
      name: '测试库',
      password: PASSWORD,
      autoLockMinutes: 15
    })

    const csvPath = await writeCsv('bitwarden.csv', BITWARDEN_CSV)
    const first = await mergeCsv(session, csvPath)
    const second = await mergeCsv(session, csvPath)

    expect(first.credentials).toHaveLength(1)
    expect(second.credentials).toHaveLength(1)
    expect(second.credentials[0]?.id).toBe(first.credentials[0]?.id)
  })

  it('导入后锁定再解锁数据完整', async () => {
    const session = await createSession()
    session.bootstrap()
    await session.create({
      path: vaultPath,
      name: '测试库',
      password: PASSWORD,
      autoLockMinutes: 15
    })
    await mergeCsv(session, await writeCsv('keepass.csv', KEEPASS_CSV))

    await session.lock('manual')
    await session.unlock(PASSWORD)

    const payload = session.getUnlockedPayload()
    expect(payload?.credentials).toHaveLength(1)
    expect(payload?.credentials[0]?.items[0]).toMatchObject({
      username: 'dave',
      password: 'secret-kp'
    })
    expect(payload?.tags.map((tag) => tag.name)).toEqual(['生活'])
  })

  it('导入后导出再导入数据完整', async () => {
    const session = await createSession()
    session.bootstrap()
    await session.create({
      path: vaultPath,
      name: '测试库',
      password: PASSWORD,
      autoLockMinutes: 15
    })
    const current = await mergeCsv(session, await writeCsv('onepassword.csv', ONEPASSWORD_CSV))

    const exportPath = join(directory, 'exported.vault')
    grantVaultPath(exportPath)
    await exportVaultFile({
      session,
      payload: current,
      targetPath: exportPath,
      exportPassword: EXPORT_PASSWORD,
      passwordMode: 'custom',
      appVersion: '0.1.0-test'
    })

    const decrypted = await decryptImportFile({
      session,
      path: exportPath,
      password: EXPORT_PASSWORD
    })

    expect(decrypted.payload.credentials).toHaveLength(1)
    expect(decrypted.payload.credentials[0]?.items[0]?.password).toBe('secret-op')
    expect(decrypted.payload.tags.map((tag) => tag.name)).toEqual(['工作'])
  })

  it('解析失败的行不阻断整批导入', async () => {
    const session = await createSession()
    session.bootstrap()
    await session.create({
      path: vaultPath,
      name: '测试库',
      password: PASSWORD,
      autoLockMinutes: 15
    })

    const csvPath = await writeCsv(
      'mixed.csv',
      `${CHROME_CSV}\n坏行,只有,三列\n第二个站点,https://ok.example.test,grace,secret-ok,`
    )
    const payload = await mergeCsv(session, csvPath)

    expect(payload.credentials).toHaveLength(2)
    expect(payload.credentials.map((entry) => entry.name)).toContain('第二个站点')
  })

  it('原生格式被拒绝且不读取文件内容', async () => {
    const session = await createSession()
    session.bootstrap()
    await session.create({
      path: vaultPath,
      name: '测试库',
      password: PASSWORD,
      autoLockMinutes: 15
    })

    const kdbxPath = join(directory, 'keepass.kdbx')
    await fs.writeFile(kdbxPath, 'not-a-csv')
    grantVaultPath(kdbxPath)

    await expect(parseExternalImportFile({ session, path: kdbxPath })).rejects.toMatchObject({
      code: 'E_IMPORT_UNSUPPORTED_FORMAT'
    })
  })
})
