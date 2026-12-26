/**
 * 本地密码生成器纯函数。
 *
 * 随机源以参数注入：主进程传 Node 官方 `crypto.randomInt`，测试传确定性序列。
 * 本模块不得引入 Node 或 Electron，也不得使用 `Math.random`。
 */
import { ERROR_MESSAGES } from './error-codes'
import type { Result } from './types/common'

export const PASSWORD_GENERATOR_MIN_LENGTH = 8
export const PASSWORD_GENERATOR_MAX_LENGTH = 128
export const PASSWORD_GENERATOR_DEFAULT_LENGTH = 20

/** 字符集固定为常量，不在运行期从配置读取。 */
export const PASSWORD_CHARSETS = {
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?'
} as const

export type PasswordCharsetKey = keyof typeof PASSWORD_CHARSETS

export const PASSWORD_CHARSET_KEYS: readonly PasswordCharsetKey[] = [
  'lowercase',
  'uppercase',
  'digits',
  'symbols'
]

/** 易混淆字符：大写 O、数字 0、小写 o、大写 I、小写 l、数字 1。 */
export const AMBIGUOUS_CHARACTERS = 'O0oIl1'

export interface PasswordGeneratorOptions {
  length: number
  lowercase: boolean
  uppercase: boolean
  digits: boolean
  symbols: boolean
  excludeAmbiguous: boolean
}

export const DEFAULT_PASSWORD_GENERATOR_OPTIONS: PasswordGeneratorOptions = {
  length: PASSWORD_GENERATOR_DEFAULT_LENGTH,
  lowercase: true,
  uppercase: true,
  digits: true,
  symbols: true,
  excludeAmbiguous: false
}

/** 返回 `[min, max)` 内的整数；由调用方注入 CSPRNG。 */
export type RandomInt = (min: number, max: number) => number

function invalidInput(): Result<never> {
  return {
    ok: false,
    error: { code: 'E_INVALID_INPUT', message: ERROR_MESSAGES.E_INVALID_INPUT }
  }
}

function selectedCharsetKeys(options: PasswordGeneratorOptions): PasswordCharsetKey[] {
  return PASSWORD_CHARSET_KEYS.filter((key) => options[key])
}

/**
 * 按选中字符集构建字符池，并过滤易混淆字符。
 * 过滤后为空的字符池被丢弃；`ambiguous` 允许测试注入不同的排除集合。
 */
export function buildCharacterPools(
  options: PasswordGeneratorOptions,
  ambiguous: string = AMBIGUOUS_CHARACTERS
): string[] {
  return selectedCharsetKeys(options)
    .map((key) => {
      const source = PASSWORD_CHARSETS[key]
      if (!options.excludeAmbiguous) return source
      return [...source].filter((char) => !ambiguous.includes(char)).join('')
    })
    .filter((pool) => pool.length > 0)
}

function shuffle(chars: string[], randomInt: RandomInt): string[] {
  for (let index = chars.length - 1; index > 0; index -= 1) {
    const swapWith = randomInt(0, index + 1)
    const current = chars[index]
    chars[index] = chars[swapWith]
    chars[swapWith] = current
  }
  return chars
}

/**
 * 生成密码。
 *
 * 先为每个选中字符集各取一个字符，再从合并字符池补齐剩余长度，最后打乱顺序：
 * 同时满足「长度精确」与「每个选中字符集至少一个代表」，且不需要重试循环。
 */
export function generatePassword(
  options: PasswordGeneratorOptions,
  randomInt: RandomInt
): Result<string> {
  if (!Number.isInteger(options.length)) return invalidInput()
  if (options.length < PASSWORD_GENERATOR_MIN_LENGTH) return invalidInput()
  if (options.length > PASSWORD_GENERATOR_MAX_LENGTH) return invalidInput()

  const pools = buildCharacterPools(options)
  if (pools.length === 0) return invalidInput()

  const combined = pools.join('')
  const chars: string[] = []
  for (const pool of pools) {
    chars.push(pool[randomInt(0, pool.length)])
  }
  while (chars.length < options.length) {
    chars.push(combined[randomInt(0, combined.length)])
  }

  return { ok: true, data: shuffle(chars, randomInt).join('') }
}
