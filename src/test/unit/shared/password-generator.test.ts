import { describe, expect, it } from 'vitest'
import {
  AMBIGUOUS_CHARACTERS,
  DEFAULT_PASSWORD_GENERATOR_OPTIONS,
  PASSWORD_CHARSETS,
  PASSWORD_GENERATOR_DEFAULT_LENGTH,
  buildCharacterPools,
  generatePassword,
  type PasswordGeneratorOptions,
  type RandomInt
} from '@shared/password-generator'

/** 确定性随机源：线性同余，便于复现。 */
function createSeededRandom(seed = 1): RandomInt {
  let state = seed >>> 0
  return (min, max) => {
    state = (state * 1664525 + 1013904223) >>> 0
    return min + (state % (max - min))
  }
}

/** 恒取区间最后一个值的随机源。 */
const lastRandom: RandomInt = (_min, max) => max - 1

function options(patch: Partial<PasswordGeneratorOptions> = {}): PasswordGeneratorOptions {
  return { ...DEFAULT_PASSWORD_GENERATOR_OPTIONS, ...patch }
}

function expectValue(result: ReturnType<typeof generatePassword>): string {
  expect(result.ok).toBe(true)
  if (!result.ok) throw new Error('expected a generated value')
  return result.data
}

function expectInvalid(result: ReturnType<typeof generatePassword>): void {
  expect(result.ok).toBe(false)
  if (result.ok) throw new Error('expected an invalid input error')
  expect(result.error.code).toBe('E_INVALID_INPUT')
}

describe('密码生成器选项校验', () => {
  it('长度小于 8 或大于 128 返回 E_INVALID_INPUT', () => {
    for (const length of [7, 129, 0, -1, 1.5, Number.NaN]) {
      expectInvalid(generatePassword(options({ length }), createSeededRandom()))
    }
  })

  it('长度 8 与 128 可正常生成', () => {
    expect(
      expectValue(generatePassword(options({ length: 8 }), createSeededRandom()))
    ).toHaveLength(8)
    expect(
      expectValue(generatePassword(options({ length: 128 }), createSeededRandom()))
    ).toHaveLength(128)
  })

  it('取消全部字符集返回 E_INVALID_INPUT', () => {
    expectInvalid(
      generatePassword(
        options({ lowercase: false, uppercase: false, digits: false, symbols: false }),
        createSeededRandom()
      )
    )
  })
})

describe('密码生成器字符集', () => {
  it('默认选项生成 20 位且四类字符均有代表', () => {
    const value = expectValue(generatePassword(options(), createSeededRandom()))
    expect(value).toHaveLength(PASSWORD_GENERATOR_DEFAULT_LENGTH)
    expect(value).toMatch(/[a-z]/)
    expect(value).toMatch(/[A-Z]/)
    expect(value).toMatch(/[0-9]/)
    expect(value).toMatch(/[^A-Za-z0-9]/)
  })

  it('只选数字时结果只含数字', () => {
    const value = expectValue(
      generatePassword(
        options({ lowercase: false, uppercase: false, symbols: false }),
        createSeededRandom()
      )
    )
    expect(value).toMatch(/^[0-9]+$/)
  })

  it('符号集不含引号、反斜杠、反引号、斜杠、尖括号、空格与管道符', () => {
    for (const char of ['"', "'", '\\', '`', '/', '<', '>', ' ', '|']) {
      expect(PASSWORD_CHARSETS.symbols).not.toContain(char)
    }
  })

  it('生成的符号均来自声明的符号集', () => {
    const allowed = new Set<string>([...PASSWORD_CHARSETS.symbols])
    const value = expectValue(
      generatePassword(
        options({ lowercase: false, uppercase: false, digits: false }),
        createSeededRandom(7)
      )
    )
    for (const char of value) expect(allowed.has(char)).toBe(true)
  })

  it('多个长度与随机源下长度精确且每个选中字符集至少一个代表', () => {
    for (let length = 8; length <= 128; length += 12) {
      for (let seed = 1; seed <= 5; seed += 1) {
        const value = expectValue(generatePassword(options({ length }), createSeededRandom(seed)))
        expect(value).toHaveLength(length)
        expect(value).toMatch(/[a-z]/)
        expect(value).toMatch(/[A-Z]/)
        expect(value).toMatch(/[0-9]/)
        expect(value).toMatch(/[^A-Za-z0-9]/)
      }
    }
  })
})

describe('排除易混淆字符', () => {
  it('开启后结果不含 O、0、o、I、l、1', () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const value = expectValue(
        generatePassword(options({ excludeAmbiguous: true }), createSeededRandom(seed))
      )
      for (const char of AMBIGUOUS_CHARACTERS) {
        expect(value).not.toContain(char)
      }
    }
  })

  it('字符池构建会过滤易混淆字符', () => {
    const pools = buildCharacterPools(
      options({ uppercase: false, digits: false, symbols: false, excludeAmbiguous: true })
    )
    expect(pools).toEqual([PASSWORD_CHARSETS.lowercase.replace(/[O0oIl1]/g, '')])
    expect(pools[0]).not.toContain('O')
    expect(pools[0]).not.toContain('l')
  })

  it('排除后变为空的字符集被忽略，其余字符集保留', () => {
    const pools = buildCharacterPools(
      options({ uppercase: false, symbols: false, excludeAmbiguous: true }),
      PASSWORD_CHARSETS.lowercase
    )
    expect(pools).toEqual([PASSWORD_CHARSETS.digits])
  })

  it('全部字符集被排除为空时字符池为空', () => {
    const pools = buildCharacterPools(
      options({ uppercase: false, digits: false, symbols: false, excludeAmbiguous: true }),
      PASSWORD_CHARSETS.lowercase
    )
    expect(pools).toEqual([])
  })
})

describe('随机源与顺序', () => {
  it('确定性随机源下输出可复现', () => {
    expect(expectValue(generatePassword(options(), createSeededRandom(42)))).toBe(
      expectValue(generatePassword(options(), createSeededRandom(42)))
    )
  })

  it('不同随机源产生不同结果', () => {
    const values = new Set<string>()
    for (let seed = 1; seed <= 10; seed += 1) {
      values.add(expectValue(generatePassword(options(), createSeededRandom(seed))))
    }
    expect(values.size).toBe(10)
  })

  it('字符顺序随随机源变化', () => {
    const firstChars = new Set<string>()
    for (let seed = 1; seed <= 30; seed += 1) {
      firstChars.add(expectValue(generatePassword(options(), createSeededRandom(seed)))[0])
    }
    expect(firstChars.size).toBeGreaterThan(1)
  })

  it('固定随机源下每个字符集各取一个代表', () => {
    const last = (value: string): string => value[value.length - 1]
    const value = expectValue(generatePassword(options({ length: 8 }), lastRandom))
    expect(value).toHaveLength(8)
    expect(value).toContain(last(PASSWORD_CHARSETS.lowercase))
    expect(value).toContain(last(PASSWORD_CHARSETS.uppercase))
    expect(value).toContain(last(PASSWORD_CHARSETS.digits))
    expect(value).toContain(last(PASSWORD_CHARSETS.symbols))
  })
})
