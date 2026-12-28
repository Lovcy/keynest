import { describe, expect, it } from 'vitest'
import { WINDOW_SECURITY_DEFAULTS, buildWebPreferences } from '../../../main/window-options'

describe('BrowserWindow 安全基线', () => {
  it('默认启用隔离与沙箱，且禁用 Node 集成', () => {
    expect(WINDOW_SECURITY_DEFAULTS).toMatchObject({
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      webSecurity: true,
      allowRunningInsecureContent: false
    })
  })

  it('preload 路径来自参数，开发构建保留 DevTools、生产关闭', () => {
    const development = buildWebPreferences('/app/preload/index.js', false)
    expect(development.preload).toBe('/app/preload/index.js')
    expect(development.devTools).toBe(true)

    const production = buildWebPreferences('/app/preload/index.js', true)
    expect(production.devTools).toBe(false)
  })

  it('安全基线与传入参数合并后仍不可被覆盖为不安全值', () => {
    const preferences = buildWebPreferences('/app/preload/index.js', true)
    expect(preferences.contextIsolation).toBe(true)
    expect(preferences.sandbox).toBe(true)
    expect(preferences.nodeIntegration).toBe(false)
  })
})
