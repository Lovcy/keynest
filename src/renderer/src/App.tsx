import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { useEffect } from 'react'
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
import { workbenchTheme } from './theme/tokens'

export function App() {
  const theme = useSettingsStore((state) => state.settings.theme)

  useEffect(() => {
    // 当前版本只有浅色样式：跟随系统在界面层同样使用浅色，深色留到后续增量。
    document.documentElement.dataset['theme'] = theme
    document.documentElement.dataset['resolvedTheme'] = 'light'
  }, [theme])

  return (
    <ConfigProvider locale={zhCN} theme={workbenchTheme}>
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
