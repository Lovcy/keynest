import { describe, expect, it } from 'vitest'
import {
  captureHostRegistry,
  isStaleE2eManifestPath,
  parseRegQueryValue,
  restoreHostRegistry,
  type HostRegistryAccess
} from '../../e2e-extension/host-registry'

const CHROME_KEY = 'HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\com.keynest.app.bridge'
const EDGE_KEY = 'HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts\\com.keynest.app.bridge'

interface FakeAccess extends HostRegistryAccess {
  writes: Array<{ key: string; value: string }>
  removes: string[]
}

/** 用内存表模拟注册表；初始值为 null 表示键不存在。 */
function createFakeAccess(initial: Record<string, string | null>): FakeAccess {
  const values = new Map(Object.entries(initial))
  const writes: Array<{ key: string; value: string }> = []
  const removes: string[] = []

  return {
    writes,
    removes,
    read: (key) => values.get(key) ?? null,
    write: (key, value) => {
      values.set(key, value)
      writes.push({ key, value })
    },
    remove: (key) => {
      values.delete(key)
      removes.push(key)
    }
  }
}

describe('parseRegQueryValue', () => {
  it('解析中文系统下的 reg query 输出', () => {
    const output = [
      'HKEY_CURRENT_USER\\Software\\Google\\Chrome\\NativeMessagingHosts\\com.keynest.app.bridge',
      '    (默认)    REG_SZ    C:\\Users\\tester\\AppData\\Roaming\\KeyNest\\bridge\\com.keynest.app.bridge.json'
    ].join('\r\n')

    expect(parseRegQueryValue(output)).toBe(
      'C:\\Users\\tester\\AppData\\Roaming\\KeyNest\\bridge\\com.keynest.app.bridge.json'
    )
  })

  it('解析带空格的安装路径', () => {
    const output = '    (Default)    REG_SZ    C:\\Program Files\\KeyNest\\manifest.json'

    expect(parseRegQueryValue(output)).toBe('C:\\Program Files\\KeyNest\\manifest.json')
  })

  it('没有默认值时返回 null', () => {
    expect(parseRegQueryValue('HKEY_CURRENT_USER\\Software\\Google\\Chrome')).toBeNull()
    expect(parseRegQueryValue('')).toBeNull()
  })
})

describe('isStaleE2eManifestPath', () => {
  it('识别指向 E2E 临时目录的值', () => {
    expect(
      isStaleE2eManifestPath(
        'C:\\Users\\tester\\AppData\\Local\\Temp\\keynest-ext-e2e-5Dj0ER\\userData\\bridge\\com.keynest.app.bridge.json'
      )
    ).toBe(true)
  })

  it('正常安装路径不算残留', () => {
    expect(
      isStaleE2eManifestPath(
        'C:\\Users\\tester\\AppData\\Roaming\\KeyNest\\bridge\\com.keynest.app.bridge.json'
      )
    ).toBe(false)
  })
})

describe('captureHostRegistry', () => {
  it('快照已注册的值，未注册的键记为 null', () => {
    const access = createFakeAccess({
      [CHROME_KEY]: 'C:\\Users\\tester\\AppData\\Roaming\\KeyNest\\bridge\\host.json',
      [EDGE_KEY]: null
    })

    const snapshot = captureHostRegistry([CHROME_KEY, EDGE_KEY], access)

    expect(snapshot.entries).toEqual([
      { key: CHROME_KEY, value: 'C:\\Users\\tester\\AppData\\Roaming\\KeyNest\\bridge\\host.json' },
      { key: EDGE_KEY, value: null }
    ])
  })

  it('上一次 E2E 残留的值按未注册处理', () => {
    const access = createFakeAccess({
      [CHROME_KEY]:
        'C:\\Users\\tester\\AppData\\Local\\Temp\\keynest-ext-e2e-5Dj0ER\\userData\\bridge\\host.json',
      [EDGE_KEY]: 'C:\\Users\\tester\\AppData\\Roaming\\KeyNest\\bridge\\host.json'
    })

    const snapshot = captureHostRegistry([CHROME_KEY, EDGE_KEY], access)

    expect(snapshot.entries[0]?.value).toBeNull()
    expect(snapshot.entries[1]?.value).toBe(
      'C:\\Users\\tester\\AppData\\Roaming\\KeyNest\\bridge\\host.json'
    )
  })
})

describe('restoreHostRegistry', () => {
  it('有值写回、无值删除', () => {
    const access = createFakeAccess({})

    restoreHostRegistry(
      {
        entries: [
          {
            key: CHROME_KEY,
            value: 'C:\\Users\\tester\\AppData\\Roaming\\KeyNest\\bridge\\host.json'
          },
          { key: EDGE_KEY, value: null }
        ]
      },
      access
    )

    expect(access.writes).toEqual([
      { key: CHROME_KEY, value: 'C:\\Users\\tester\\AppData\\Roaming\\KeyNest\\bridge\\host.json' }
    ])
    expect(access.removes).toEqual([EDGE_KEY])
  })

  it('单个键恢复失败不影响其余键', () => {
    const access = createFakeAccess({})
    access.write = (key, value) => {
      if (key === CHROME_KEY) throw new Error('reg add 失败')
      access.writes.push({ key, value })
    }

    expect(() =>
      restoreHostRegistry(
        {
          entries: [
            { key: CHROME_KEY, value: 'C:\\first.json' },
            { key: EDGE_KEY, value: 'C:\\second.json' }
          ]
        },
        access
      )
    ).not.toThrow()

    expect(access.writes).toEqual([{ key: EDGE_KEY, value: 'C:\\second.json' }])
  })
})
