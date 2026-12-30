import { describe, expect, it } from 'vitest'
import {
  isQuitRequestSignal,
  QUIT_REQUEST_FLAG,
  QUIT_REQUEST_NO_INSTANCE_EXIT_CODE,
  QUIT_REQUEST_SIGNAL,
  resolveLaunchMode
} from '../../../main/launch-mode'

const argv = (extra: string[] = []): string[] => ['keynest.exe', ...extra]

describe('resolveLaunchMode', () => {
  it('无开关且非 host 时为普通启动', () => {
    expect(resolveLaunchMode({ argv: argv(), isNativeHost: false })).toBe('normal')
  })

  it('stdio 为管道时按 Native Messaging host 启动', () => {
    expect(resolveLaunchMode({ argv: argv(), isNativeHost: true })).toBe('native-host')
  })

  it('带 --quit 时优先按退出请求处理', () => {
    expect(resolveLaunchMode({ argv: argv([QUIT_REQUEST_FLAG]), isNativeHost: false })).toBe(
      'quit-request'
    )
  })

  it('退出请求优先于 host 判定：安装器调起时 stdout 同样是管道', () => {
    expect(resolveLaunchMode({ argv: argv([QUIT_REQUEST_FLAG]), isNativeHost: true })).toBe(
      'quit-request'
    )
  })

  it('开关与其它参数混排时仍然识别', () => {
    expect(
      resolveLaunchMode({
        argv: ['keynest.exe', '--no-sandbox', QUIT_REQUEST_FLAG],
        isNativeHost: false
      })
    ).toBe('quit-request')
  })

  it('开关区分大小写，不误判相近写法', () => {
    expect(resolveLaunchMode({ argv: argv(['--QUIT']), isNativeHost: false })).toBe('normal')
    expect(resolveLaunchMode({ argv: argv(['--quit=1']), isNativeHost: false })).toBe('normal')
  })
})

describe('QUIT_REQUEST_NO_INSTANCE_EXIT_CODE', () => {
  it('没有已运行实例时用非 0 退出码，安装器据此跳过等待', () => {
    expect(QUIT_REQUEST_NO_INSTANCE_EXIT_CODE).not.toBe(0)
  })
})

describe('isQuitRequestSignal', () => {
  it('接受单实例附加数据里的退出标记', () => {
    expect(isQuitRequestSignal(QUIT_REQUEST_SIGNAL)).toBe(true)
  })

  it('忽略缺失、类型不符或非布尔真值的输入', () => {
    for (const input of [undefined, null, '', 'quit', [], {}, { quit: false }, { quit: 'true' }]) {
      expect(isQuitRequestSignal(input)).toBe(false)
    }
  })
})
