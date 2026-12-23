import { describe, expect, it } from 'vitest'
import { coarseCpuModel, coarseMemoryGb, coarsePlatformLabel } from '../../e2e/report-env'

describe('report-env 环境脱敏', () => {
  it('Windows 只保留粗粒度系统标签', () => {
    expect(coarsePlatformLabel('win32', '10.0.99999')).toBe('Windows 10/11')
  })

  it('非 Windows 保留平台与发行版', () => {
    expect(coarsePlatformLabel('linux', '6.8.0')).toBe('linux 6.8.0')
  })

  it('CPU 只保留级别，不保留具体型号', () => {
    expect(coarseCpuModel('12th Gen Intel(R) Core(TM) i7-9999KF')).toBe('Intel Core i7 class')
    expect(coarseCpuModel('12th Gen Intel(R) Core(TM) i5-12600K')).toBe('Intel Core i5 class')
    expect(coarseCpuModel('AMD Ryzen 7 5800X 8-Core Processor')).toBe('AMD Ryzen 7 class')
    expect(coarseCpuModel(undefined)).toBe('x86-64')
  })

  it('内存按 8 GB 粒度取整且不暴露精确值', () => {
    expect(coarseMemoryGb(31.8 * 1024 ** 3)).toBe(32)
    expect(coarseMemoryGb(16 * 1024 ** 3)).toBe(16)
    expect(coarseMemoryGb(1024 ** 3)).toBe(8)
  })
})
