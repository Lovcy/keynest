import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { useEffect } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { ClipboardNotifier } from './components/ClipboardNotifier'
import { PagePlaceholder } from './components/PagePlaceholder'
import { SessionBridge } from './components/SessionBridge'
import { CreateVaultPage } from './routes/CreateVaultPage'
import { CredentialDetailPage } from './routes/CredentialDetailPage'
import { EntryRedirect } from './routes/EntryRedirect'
import { HomePage } from './routes/HomePage'
import { LockedScreen } from './routes/LockedScreen'
import { OpenVaultPage } from './routes/OpenVaultPage'
import { SettingsPage } from './routes/SettingsPage'
import { WelcomePage } from './routes/WelcomePage'
import { useSettingsStore } from './stores/settings-store'

export function App() {
  const theme = useSettingsStore((state) => state.settings.theme)

  useEffect(() => {
    // 当前版本只有浅色样式：跟随系统在界面层同样使用浅色，深色留到后续增量。
    document.documentElement.dataset['theme'] = theme
    document.documentElement.dataset['resolvedTheme'] = 'light'
  }, [theme])

  return (
    <ConfigProvider locale={zhCN} theme={{ token: { colorPrimary: '#4f46e5' } }}>
      <AntdApp>
        <HashRouter>
          <SessionBridge>
            <ClipboardNotifier />
            <Routes>
              <Route path="/" element={<EntryRedirect />} />
              <Route path="/welcome" element={<WelcomePage />} />
              <Route path="/create" element={<CreateVaultPage />} />
              <Route path="/open" element={<OpenVaultPage />} />
              <Route path="/vault" element={<HomePage />} />
              <Route path="/vault/credentials/:credentialId" element={<CredentialDetailPage />} />
              <Route path="/vault/settings" element={<SettingsPage />} />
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
