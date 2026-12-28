import { describe, expect, it } from 'vitest'
import {
  EXTERNAL_IMPORT_FALLBACK_NAME,
  buildExternalImportPayload,
  parseExternalImport
} from '../../../shared/import/external-import'
import type { ExternalImportRow } from '../../../shared/import/external-import'
import { buildImportTemplateCsv } from '../../../shared/import/source-rules'

const CHROME_HEADER = 'name,url,username,password,note'
const FIREFOX_HEADER =
  'url,username,password,httpRealm,formActionOrigin,guid,timeCreated,timeLastUsed,timePasswordChanged'

function parse(text: string, limits?: { maxBytes?: number; maxRows?: number }) {
  return parseExternalImport({ text, byteLength: Buffer.byteLength(text), limits })
}

/** 构造一条解析后的行，默认无标签、无收藏、无图标。 */
function row(overrides: Partial<ExternalImportRow> = {}): ExternalImportRow {
  return {
    line: 2,
    name: 'A',
    url: '',
    username: 'a',
    password: 'p',
    notes: '',
    groups: [],
    favorite: false,
    icon: '',
    ...overrides
  }
}

describe('parseExternalImport', () => {
  it('识别 Chrome/Edge 导出的列', () => {
    const result = parse(`${CHROME_HEADER}\n示例站点,https://example.com,alice,secret,工作账号`)
    expect(result.status).toBe('ok')
    expect(result.rows).toEqual([
      {
        line: 2,
        name: '示例站点',
        url: 'https://example.com',
        username: 'alice',
        password: 'secret',
        notes: '工作账号',
        groups: [],
        favorite: false,
        icon: ''
      }
    ])
    expect(result.failures).toEqual([])
    expect(result).toMatchObject({ source: 'chrome', sourceOverridden: false })
  })

  it('识别 Firefox 导出的列并忽略附加列', () => {
    const result = parse(`${FIREFOX_HEADER}\nhttps://example.com,alice,secret,,,,,,`)
    expect(result.status).toBe('ok')
    expect(result.rows).toEqual([
      {
        line: 2,
        name: 'example.com',
        url: 'https://example.com',
        username: 'alice',
        password: 'secret',
        notes: '',
        groups: [],
        favorite: false,
        icon: ''
      }
    ])
    expect(result).toMatchObject({ source: 'firefox' })
  })

  it('列名大小写与首尾空白不影响映射', () => {
    const result = parse(' Name , URL ,Username,Password \n示例,https://example.com,alice,secret')
    expect(result.status).toBe('ok')
    expect(result.rows[0]).toMatchObject({ name: '示例', url: 'https://example.com' })
  })

  it('未知列被忽略', () => {
    const result = parse(
      `${CHROME_HEADER},extra1,extra2\n示例,https://example.com,alice,secret,,x,y`
    )
    expect(result.status).toBe('ok')
    expect(result.rows).toHaveLength(1)
  })

  it('缺少 url 列判定为不支持的格式', () => {
    const result = parse('name,username,password\n示例,alice,secret')
    expect(result).toMatchObject({ status: 'error', code: 'E_IMPORT_UNSUPPORTED_FORMAT' })
  })

  it('缺少 username 列判定为不支持的格式', () => {
    const result = parse('name,url,password\n示例,https://example.com,secret')
    expect(result).toMatchObject({ status: 'error', code: 'E_IMPORT_UNSUPPORTED_FORMAT' })
  })

  it('缺少 password 列判定为不支持的格式', () => {
    const result = parse('name,url,username\n示例,https://example.com,alice')
    expect(result).toMatchObject({ status: 'error', code: 'E_IMPORT_UNSUPPORTED_FORMAT' })
  })

  it('空文件返回没有可导入数据', () => {
    expect(parse('')).toMatchObject({ status: 'error', code: 'E_IMPORT_EMPTY' })
  })

  it('只有表头返回没有可导入数据', () => {
    expect(parse(CHROME_HEADER)).toMatchObject({ status: 'error', code: 'E_IMPORT_EMPTY' })
  })

  it('字段数与表头不符的行报错，其余行正常导入', () => {
    const result = parse(`${CHROME_HEADER}\n示例,https://example.com,alice,secret,\n坏行,只有,三列`)
    expect(result.status).toBe('ok')
    expect(result.rows).toHaveLength(1)
    expect(result.failures).toEqual([{ line: 3, reason: 'E_IMPORT_ROW_FIELDS' }])
  })

  it('引号损坏的行报错，其余行正常导入', () => {
    const result = parse(
      `${CHROME_HEADER}\n示例,https://example.com,alice,secret,\n"坏行,https://x.test,a,b,`
    )
    expect(result.status).toBe('ok')
    expect(result.rows).toHaveLength(1)
    expect(result.failures).toEqual([{ line: 3, reason: 'E_IMPORT_ROW_MALFORMED' }])
  })

  it('网址、用户名与密码都为空的行报错', () => {
    const result = parse(
      `${CHROME_HEADER}\n只有备注,,,,备注内容\n示例,https://example.com,alice,secret,`
    )
    expect(result.status).toBe('ok')
    expect(result.rows).toHaveLength(1)
    expect(result.failures).toEqual([{ line: 2, reason: 'E_IMPORT_ROW_MISSING' }])
  })

  it('全部行失败时返回没有可导入数据并保留失败清单', () => {
    const result = parse(`${CHROME_HEADER}\n坏行,只有,三列`)
    expect(result).toMatchObject({ status: 'error', code: 'E_IMPORT_EMPTY' })
    expect(result.failures).toEqual([{ line: 2, reason: 'E_IMPORT_ROW_FIELDS' }])
  })

  it('名称缺失时由网址 host 推导', () => {
    const result = parse(`${FIREFOX_HEADER}\nhttps://www.example.com/login,alice,secret,,,,,,`)
    expect(result.rows[0]?.name).toBe('www.example.com')
  })

  it('名称与网址都为空时使用固定名称', () => {
    const result = parse('name,url,username,password\n,,alice,secret')
    expect(result.rows[0]?.name).toBe(EXTERNAL_IMPORT_FALLBACK_NAME)
  })

  it('空网址合法且不伪造值', () => {
    const result = parse('name,url,username,password\n示例,,alice,secret')
    expect(result.rows[0]).toMatchObject({ url: '', username: 'alice' })
  })

  it('密码前导零与首尾空格按原样保留', () => {
    const result = parse('name,url,username,password\n示例,https://example.com,alice, 001234 ')
    expect(result.rows[0]?.password).toBe(' 001234 ')
  })

  it('空密码保留为空字符串', () => {
    const result = parse('name,url,username,password\n示例,https://example.com,alice,')
    expect(result.rows[0]?.password).toBe('')
  })

  it('超过大小上限返回文件过大', () => {
    const result = parseExternalImport({
      text: `${CHROME_HEADER}\n示例,https://example.com,alice,secret,`,
      byteLength: 999,
      limits: { maxBytes: 10 }
    })
    expect(result).toMatchObject({ status: 'error', code: 'E_IMPORT_FILE_TOO_LARGE' })
  })

  it('超过行数上限返回行数过多', () => {
    const result = parse(
      `${CHROME_HEADER}\n示例,https://example.com,alice,secret,\n第二个,https://b.test,bob,pw,`,
      { maxRows: 1 }
    )
    expect(result).toMatchObject({ status: 'error', code: 'E_IMPORT_TOO_MANY_ROWS' })
  })
})

describe('buildExternalImportPayload', () => {
  const now = '2026-12-24T00:00:00.000Z'
  let sequence = 0
  const newId = (): string => `id-${(sequence += 1)}`

  it('每条凭据生成一个默认账号项', () => {
    const payload = buildExternalImportPayload(
      [
        {
          line: 2,
          name: '示例站点',
          url: 'https://example.com',
          username: 'alice',
          password: 'secret',
          notes: '备注',
          groups: [],
          favorite: false,
          icon: ''
        }
      ],
      { newId, now, vaultName: '导入' }
    )

    expect(payload.credentials).toHaveLength(1)
    expect(payload.credentials[0]).toMatchObject({
      name: '示例站点',
      type: 'website',
      url: 'https://example.com',
      notes: '备注'
    })
    expect(payload.credentials[0]?.items).toHaveLength(1)
    expect(payload.credentials[0]?.items[0]).toMatchObject({
      username: 'alice',
      password: 'secret',
      isDefault: true,
      name: ''
    })
  })

  it('凭据类型恒为 website，不因密码像卡号而改变', () => {
    const payload = buildExternalImportPayload(
      [
        {
          line: 2,
          name: '示例',
          url: 'https://example.com',
          username: 'alice',
          password: '4111111111111111',
          notes: '',
          groups: [],
          favorite: false,
          icon: ''
        }
      ],
      { newId, now, vaultName: '导入' }
    )
    expect(payload.credentials[0]?.type).toBe('website')
  })

  it('分组列按名称去重生成标签', () => {
    const payload = buildExternalImportPayload(
      [
        row({ name: 'A', groups: ['工作'] }),
        row({ name: 'B', groups: ['工作'] }),
        row({ name: 'C', groups: ['生活'] })
      ],
      { newId, now, vaultName: '导入' }
    )

    expect(payload.tags.map((tag) => tag.name)).toEqual(['工作', '生活'])
    const workTagId = payload.tags[0]?.id
    expect(payload.credentials[0]?.tagIds).toEqual([workTagId])
    expect(payload.credentials[1]?.tagIds).toEqual([workTagId])
    expect(payload.credentials[2]?.tagIds).toEqual([payload.tags[1]?.id])
  })

  it('多标签写入同一条凭据', () => {
    const payload = buildExternalImportPayload([row({ name: 'A', groups: ['工作', '生活'] })], {
      newId,
      now,
      vaultName: '导入'
    })

    expect(payload.tags.map((tag) => tag.name)).toEqual(['工作', '生活'])
    expect(payload.credentials[0]?.tagIds).toHaveLength(2)
  })

  it('空分组不产生标签', () => {
    const payload = buildExternalImportPayload([row({ name: 'A', groups: [] })], {
      newId,
      now,
      vaultName: '导入'
    })

    expect(payload.tags).toEqual([])
    expect(payload.credentials[0]?.tagIds).toEqual([])
  })

  it('嵌套分组不拆分', () => {
    const payload = buildExternalImportPayload([row({ name: 'A', groups: ['工作/研发'] })], {
      newId,
      now,
      vaultName: '导入'
    })

    expect(payload.tags.map((tag) => tag.name)).toEqual(['工作/研发'])
  })

  it('收藏标记写入凭据', () => {
    const payload = buildExternalImportPayload(
      [row({ name: 'A', favorite: true }), row({ name: 'B', favorite: false })],
      { newId, now, vaultName: '导入' }
    )

    expect(payload.credentials[0]?.favorite).toBe(true)
    expect(payload.credentials[1]?.favorite).toBe(false)
  })

  it('按文件名把图标解析为图片资产', () => {
    const asset = {
      id: 'hash-1',
      mime: 'image/png' as const,
      size: 12,
      sha256: 'hash-1',
      data: 'iVBORw0KGgo=',
      createdAt: now
    }
    const payload = buildExternalImportPayload([row({ name: 'A', icon: 'logo.png' })], {
      newId,
      now,
      vaultName: '导入',
      images: { 'logo.png': asset }
    })

    expect(payload.credentials[0]?.imageId).toBe('hash-1')
    expect(payload.images).toEqual({ 'hash-1': asset })
  })

  it('图标文件名不在图片表中时不带图标', () => {
    const payload = buildExternalImportPayload([row({ name: 'A', icon: 'missing.png' })], {
      newId,
      now,
      vaultName: '导入',
      images: {}
    })

    expect(payload.credentials[0]?.imageId).toBeNull()
    expect(payload.images).toEqual({})
  })

  it('没有图标列时不带图标', () => {
    const payload = buildExternalImportPayload([row({ name: 'A', icon: '' })], {
      newId,
      now,
      vaultName: '导入'
    })

    expect(payload.credentials[0]?.imageId).toBeNull()
  })
})

describe('多来源识别与映射', () => {
  const BITWARDEN_HEADER =
    'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp'
  const ONEPASSWORD_HEADER = 'Title,Url,Username,Password,OTFAuth,Archive,Tags,Notes'
  const LASTPASS_HEADER = 'url,username,password,extra,name,grouping,fav'
  const KEEPASS_HEADER = 'Account,Login Name,Password,Web Site,Comments,Group'

  it('识别 Bitwarden 并映射 login_* 列', () => {
    const result = parse(
      `${BITWARDEN_HEADER}\n工作,1,login,示例站点,备注,,,https://example.com,alice,secret,JBSWY3DPEHPK3PXP`
    )

    expect(result).toMatchObject({ status: 'ok', source: 'bitwarden' })
    expect(result.rows[0]).toMatchObject({
      name: '示例站点',
      url: 'https://example.com',
      username: 'alice',
      password: 'secret',
      notes: '备注',
      groups: ['工作'],
      favorite: true
    })
  })

  it('识别 1Password 并映射 Title/Tags', () => {
    const result = parse(
      `${ONEPASSWORD_HEADER}\n示例站点,https://example.com,alice,secret,OTPSECRET,0,工作;研发,备注`
    )

    expect(result).toMatchObject({ status: 'ok', source: 'onepassword' })
    expect(result.rows[0]).toMatchObject({
      name: '示例站点',
      url: 'https://example.com',
      notes: '备注',
      groups: ['工作;研发']
    })
  })

  it('识别 LastPass 并映射 extra/grouping/fav', () => {
    const result = parse(
      `${LASTPASS_HEADER}\nhttps://example.com,alice,secret,备注,示例站点,工作,1`
    )

    expect(result).toMatchObject({ status: 'ok', source: 'lastpass' })
    expect(result.rows[0]).toMatchObject({
      name: '示例站点',
      notes: '备注',
      groups: ['工作'],
      favorite: true
    })
  })

  it('识别 KeePass 并映射 Account/Web Site', () => {
    const result = parse(`${KEEPASS_HEADER}\n示例站点,alice,secret,https://example.com,备注,工作`)

    expect(result).toMatchObject({ status: 'ok', source: 'keepass' })
    expect(result.rows[0]).toMatchObject({
      name: '示例站点',
      url: 'https://example.com',
      username: 'alice',
      notes: '备注',
      groups: ['工作']
    })
  })

  it('LastPass 与 Firefox 同时匹配时按区分性列判定为 lastpass', () => {
    const result = parse(`${LASTPASS_HEADER}\nhttps://example.com,alice,secret,备注,示例,工作,0`)
    expect(result).toMatchObject({ status: 'ok', source: 'lastpass' })
  })

  it('无法识别的表头返回不支持的格式', () => {
    const result = parse('foo,bar\n1,2')
    expect(result).toMatchObject({ status: 'error', code: 'E_IMPORT_UNSUPPORTED_FORMAT' })
  })

  it('用户手选来源覆盖自动识别', () => {
    const result = parseExternalImport({
      text: `${LASTPASS_HEADER}\nhttps://example.com,alice,secret,备注,示例,工作,0`,
      byteLength: 128,
      source: 'firefox'
    })

    expect(result).toMatchObject({ status: 'ok', source: 'firefox', sourceOverridden: true })
  })

  it('手选来源缺少必填列时返回不支持的格式', () => {
    const result = parseExternalImport({
      text: `${LASTPASS_HEADER}\nhttps://example.com,alice,secret,备注,示例,工作,0`,
      byteLength: 128,
      source: 'bitwarden'
    })

    expect(result).toMatchObject({ status: 'error', code: 'E_IMPORT_UNSUPPORTED_FORMAT' })
  })

  it('收藏列只把 1 与 true 判为真', () => {
    const rows = parse(
      `${LASTPASS_HEADER}\nhttps://a.test,a,p,,A,组,1\nhttps://b.test,b,p,,B,组,true\nhttps://c.test,c,p,,C,组,TRUE\nhttps://d.test,d,p,,D,组,0\nhttps://e.test,e,p,,E,组,`
    )
    expect(rows.status).toBe('ok')
    expect(rows.rows.map((row) => row.favorite)).toEqual([true, true, true, false, false])
  })

  it('Bitwarden 的 card 行按 website 导入', () => {
    const result = parse(
      `${BITWARDEN_HEADER}\n,,card,我的卡,备注,,,https://example.com,alice,secret,`
    )
    expect(result).toMatchObject({ status: 'ok', source: 'bitwarden' })
    expect(result.rows[0]?.name).toBe('我的卡')

    const payload = buildExternalImportPayload(result.rows, {
      newId: (() => {
        let n = 0
        return () => `id-${(n += 1)}`
      })(),
      now: '2026-12-28T00:00:00.000Z',
      vaultName: '导入'
    })
    expect(payload.credentials[0]?.type).toBe('website')
  })
})

describe('钥匣 CSV 模板', () => {
  const TEMPLATE_HEADER = '名称,网址,用户名,密码,备注,标签,图标'

  it('模板只有表头且带 BOM', () => {
    const csv = buildImportTemplateCsv()
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toBe(`\uFEFF${TEMPLATE_HEADER}\r\n`)
  })

  it('模板能被解析回钥匣来源', () => {
    const result = parse(
      `${TEMPLATE_HEADER}\r\n示例站点,https://example.com,alice,secret,备注,工作,logo.png`
    )
    expect(result).toMatchObject({ status: 'ok', source: 'keynest' })
    expect(result.rows[0]).toMatchObject({
      name: '示例站点',
      url: 'https://example.com',
      username: 'alice',
      password: 'secret',
      notes: '备注',
      groups: ['工作'],
      icon: 'logo.png'
    })
  })

  it('标签列按逗号拆成多个标签', () => {
    const result = parse(
      `${TEMPLATE_HEADER}\r\n示例站点,https://example.com,alice,secret,,"工作,生活",`
    )
    expect(result.status).toBe('ok')
    expect(result.rows[0]?.groups).toEqual(['工作', '生活'])
  })

  it('标签列为空时没有标签', () => {
    const result = parse(`${TEMPLATE_HEADER}\r\n示例站点,https://example.com,alice,secret,,,`)
    expect(result.status).toBe('ok')
    expect(result.rows[0]?.groups).toEqual([])
    expect(result.rows[0]?.icon).toBe('')
  })

  it('缺少网址列时无法识别为钥匣模板', () => {
    const result = parse('名称,用户名,密码\n示例,alice,secret')
    expect(result).toMatchObject({ status: 'error', code: 'E_IMPORT_UNSUPPORTED_FORMAT' })
  })

  it('空模板（仅表头）返回没有可导入数据', () => {
    const result = parse(buildImportTemplateCsv())
    expect(result).toMatchObject({ status: 'error', code: 'E_IMPORT_EMPTY' })
  })
})
