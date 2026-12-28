import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { useEffect, useLayoutEffect, useState } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { ClipboardNotifier } from './components/ClipboardNotifier'
import { VaultShell } from './components/layout/VaultShell'
import { PagePlaceholder } from './components/PagePlaceholder'
import { SessionBridge } from './components/SessionBridge'
import { BackupPage } from './routes/BackupPage'
import { CreateVaultPage } from './routes/CreateVaultPage'
import { CredentialDetailPage } from './routes/CredentialDetailPage'
import { EntryRedirect } from './routes/EntryRedirect'
import { HomePage } from './routes/HomePage'
import { LockedScreen } from './routes/LockedScreen'
import { OpenVaultPage } from './routes/OpenVaultPage'
import { SecurityAuditPage } from './routes/SecurityAuditPage'
import { SettingsPage } from './routes/SettingsPage'
import { TrashPage } from './routes/TrashPage'
import { VaultLibraryPage } from './routes/VaultLibraryPage'
import { WelcomePage } from './routes/WelcomePage'
import { useSettingsStore } from './stores/settings-store'
import { resolveTheme } from './theme/resolve-theme'
import { resolveWorkbenchTheme } from './theme/tokens'

const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)'

function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia(DARK_MEDIA_QUERY).matches
}

export function App() {
  const theme = useSettingsStore((state) => state.settings.theme)
  const [systemDark, setSystemDark] = useState(systemPrefersDark)

  // 偏好为 system 时订阅系统主题变化；显式浅/深色不受系统切换影响。
  useEffect(() => {
    if (theme !== 'system' || typeof window.matchMedia !== 'function') return
    const media = window.matchMedia(DARK_MEDIA_QUERY)
    const onChange = (event: MediaQueryListEvent): void => setSystemDark(event.matches)
    setSystemDark(media.matches)
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    }
    return undefined
  }, [theme])

  const resolved = resolveTheme(theme, systemDark)

  // 首帧前写入属性，避免深色启动时先绘制一帧浅色。
  useLayoutEffect(() => {
    document.documentElement.dataset['theme'] = theme
    document.documentElement.dataset['resolvedTheme'] = resolved
  }, [theme, resolved])

  return (
    <ConfigProvider locale={zhCN} theme={resolveWorkbenchTheme(resolved)}>
      <AntdApp component={false}>
        <HashRouter>
          <SessionBridge>
            <ClipboardNotifier />
            <Routes>
              <Route path="/" element={<EntryRedirect />} />
              <Route path="/welcome" element={<WelcomePage />} />
              <Route path="/create" element={<CreateVaultPage />} />
              <Route path="/open" element={<OpenVaultPage />} />
              <Route path="/vaults" element={<VaultLibraryPage />} />
              <Route element={<VaultShell />}>
                <Route path="/vault" element={<HomePage />} />
                <Route path="/vault/credentials/:credentialId" element={<CredentialDetailPage />} />
                <Route path="/vault/security" element={<SecurityAuditPage />} />
                <Route path="/vault/backup" element={<BackupPage />} />
                <Route path="/vault/trash" element={<TrashPage />} />
                <Route path="/vault/settings" element={<SettingsPage />} />
              </Route>
              <Route path="/locked" element={<LockedScreen />} />
              <Route
                path="*"
                element={
                  <PagePlaceholder title="页面不存在" description="请返回欢迎页重新开始。" />
                }
              />
            </Routes>
          </SessionBridge>
        </HashRouter>
      </AntdApp>
    </ConfigProvider>
  )
}
