// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Result } from '@shared/types/common'
import type { ExtensionInfo, WorkbenchApi } from '@shared/types/ipc'
import { AboutCard } from '../../../renderer/src/components/settings/AboutCard'
import { useSettingsStore } from '../../../renderer/src/stores/settings-store'

function info(overrides: Partial<ExtensionInfo> = {}): ExtensionInfo {
  return {
    extensionDir: 'C:/repo/dist-extension',
    available: true,
    extensionId: 'mielldfebdgoddhhejpplibmmkooaink',
    version: '0.2.0',
    hostRegistered: { chrome: true, edge: true },
    ...overrides
  }
}

function installApi(extensionInfo: ExtensionInfo | null): void {
  const getInfo = vi.fn(async (): Promise<Result<ExtensionInfo>> =>
    extensionInfo === null
      ? { ok: false as const, error: { code: 'E_INTERNAL', message: '发生未知错误' } }
      : { ok: true as const, data: extensionInfo }
  )

  Object.defineProperty(window, 'workbench', {
    configurable: true,
    writable: true,
    value: { extension: { getInfo } } as unknown as WorkbenchApi
  })
}

afterEach(() => {
  useSettingsStore.getState().reset()
  Object.defineProperty(window, 'workbench', {
    configurable: true,
    writable: true,
    value: undefined
  })
})

describe('AboutCard', () => {
  it('版本一致时显示成功状态', async () => {
    useSettingsStore.setState({ appVersion: '0.2.0' })
    installApi(info({ version: '0.2.0' }))

    render(<AboutCard />)

    expect(await screen.findByTestId('about-extension-version')).toHaveTextContent('0.2.0')
    expect(screen.getByTestId('about-app-version')).toHaveTextContent('0.2.0')
    expect(screen.getByTestId('about-version-status')).toHaveTextContent('一致')
  })

  it('版本不一致时标红并给出提示', async () => {
    useSettingsStore.setState({ appVersion: '0.3.0' })
    installApi(info({ version: '0.2.0' }))

    render(<AboutCard />)

    expect(await screen.findByTestId('about-version-status')).toHaveTextContent('不一致')
    expect(screen.getByText('应用版本与扩展版本不一致')).toBeInTheDocument()
  })

  it('检测不到扩展时显示未检测到扩展', async () => {
    useSettingsStore.setState({ appVersion: '0.2.0' })
    installApi(info({ available: false, version: null }))

    render(<AboutCard />)

    expect(await screen.findByTestId('about-version-status')).toHaveTextContent('未检测到扩展')
    expect(screen.getByTestId('about-extension-version')).toHaveTextContent('未检测到扩展')
  })

  it('扩展接口不可用时显示未知版本', async () => {
    useSettingsStore.setState({ appVersion: '0.2.0' })
    installApi(null)

    render(<AboutCard />)

    expect(screen.getByTestId('about-app-version')).toHaveTextContent('0.2.0')
    expect(await screen.findByTestId('about-version-status')).toHaveTextContent('未检测到扩展')
  })

  it('应用版本未知时显示未知', async () => {
    useSettingsStore.setState({ appVersion: null })
    installApi(info({ version: '0.2.0' }))

    render(<AboutCard />)

    expect(screen.getByTestId('about-app-version')).toHaveTextContent('未知')
    expect(await screen.findByTestId('about-version-status')).toHaveTextContent('一致')
  })
})
