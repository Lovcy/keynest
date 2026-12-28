import { arch, cpus, platform, release, totalmem } from 'node:os'

/**
 * 公开仓库只记录环境类别，避免把开发机型号、系统构建号与精确内存写入报告。
 */

export function coarsePlatformLabel(platformName: string, releaseValue: string): string {
  if (platformName === 'win32') return 'Windows 10/11'
  return `${platformName} ${releaseValue}`
}

export function coarseCpuModel(model: string | undefined): string {
  const normalized = (model ?? '').toUpperCase()
  if (normalized.includes('I7')) return 'Intel Core i7 class'
  if (normalized.includes('I5')) return 'Intel Core i5 class'
  if (normalized.includes('RYZEN 7')) return 'AMD Ryzen 7 class'
  if (normalized.includes('RYZEN 5')) return 'AMD Ryzen 5 class'
  return 'x86-64'
}

/** 以 8 GB 为粒度取整，避免暴露精确内存容量。 */
export function coarseMemoryGb(totalBytes: number): number {
  return Math.max(8, Math.round(totalBytes / 1024 ** 3 / 8) * 8)
}

export interface EnvironmentReport {
  platform: string
  release: string
  arch: string
  cpu: string
  cpuCount: number
  totalMemoryGb: number
}

export function buildEnvironmentReport(): EnvironmentReport {
  const cpuList = cpus()
  return {
    platform: platform(),
    release: coarsePlatformLabel(platform(), release()),
    arch: arch(),
    cpu: coarseCpuModel(cpuList[0]?.model),
    cpuCount: cpuList.length,
    totalMemoryGb: coarseMemoryGb(totalmem())
  }
}
