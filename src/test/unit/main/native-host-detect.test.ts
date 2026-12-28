import { describe, expect, it } from 'vitest'
import { isNativeHostMode, isPipeMode } from '../../../main/native-host/detect'

describe('isPipeMode', () => {
  it('识别管道', () => {
    // Windows 上管道的 fstat mode 是 S_IFIFO（4096），但 Stats.isFIFO() 返回 false。
    expect(isPipeMode(4096)).toBe(true)
    expect(isPipeMode(0o010000)).toBe(true)
  })

  it('拒绝字符设备、普通文件与套接字', () => {
    expect(isPipeMode(0o020000)).toBe(false)
    expect(isPipeMode(0o100000)).toBe(false)
    expect(isPipeMode(8630)).toBe(false)
    expect(isPipeMode(33206)).toBe(false)
  })
})

describe('isNativeHostMode', () => {
  it('stdin 与 stdout 都是管道时为 true', () => {
    expect(isNativeHostMode(() => ({ mode: 4096 }))).toBe(true)
  })

  it('任一不是管道时为 false', () => {
    const modes = [4096, 8630]
    let call = 0
    expect(isNativeHostMode(() => ({ mode: modes[call++] ?? 0 }))).toBe(false)
  })

  it('fstat 抛错时为 false', () => {
    expect(
      isNativeHostMode(() => {
        throw new Error('EBADF')
      })
    ).toBe(false)
  })
})
