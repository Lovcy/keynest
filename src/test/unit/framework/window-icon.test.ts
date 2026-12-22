import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveWindowIconPath } from '../../../main/window-options'

describe('BrowserWindow 图标', () => {
  it('开发构建与打包构建都解析到同一份 resources/icon.png', () => {
    const development = resolveWindowIconPath(resolve(process.cwd(), 'src/main'))
    const packaged = resolveWindowIconPath(resolve(process.cwd(), 'out/main'))

    expect(development).toBe(packaged)
    expect(existsSync(development)).toBe(true)
  })

  it('图标是至少 256×256 的 PNG，可用于窗口和打包转换', () => {
    const iconPath = resolveWindowIconPath(resolve(process.cwd(), 'src/main'))
    const buffer = readFileSync(iconPath)

    expect(buffer.subarray(1, 4).toString('ascii')).toBe('PNG')
    expect(buffer.readUInt32BE(16)).toBeGreaterThanOrEqual(256)
    expect(buffer.readUInt32BE(20)).toBeGreaterThanOrEqual(256)
  })
})
