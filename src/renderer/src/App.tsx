import { App as AntdApp, ConfigProvider } from 'antd'
import type { ThemeConfig } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { useEffect } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { ClipboardNotifier } from './components/ClipboardNotifier'
import { VaultShell } from './components/layout/VaultShell'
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

/** 黄铜 × 石墨：黄铜只用于主操作与当前状态，其余保持石墨与纸白。 */
const workbenchTheme: ThemeConfig = {
  token: {
    colorPrimary: '#9a6326',
    colorInfo: '#9a6326',
    colorLink: '#8a5722',
    colorSuccess: '#3f7a5a',
    colorWarning: '#a9741f',
    colorError: '#a5372c',
    colorBgLayout: '#f7f5f0',
    colorBgContainer: '#ffffff',
    colorBorder: '#e3ded3',
    colorBorderSecondary: '#ece7dd',
    colorText: '#1f2422',
    colorTextSecondary: '#59625e',
    colorTextTertiary: '#8b938f',
    borderRadius: 10,
    borderRadiusLG: 14,
    controlHeight: 36,
    fontSize: 14,
    fontFamily:
      "'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif",
    boxShadowSecondary: '0 14px 36px rgb(31 36 34 / 10%)'
  },
  components: {
    Button: { primaryShadow: 'none', defaultShadow: 'none' },
    Card: { headerFontSize: 15 },
    Tag: { defaultBg: '#f4ebdd', defaultColor: '#7a5220' },
    Layout: { bodyBg: '#f7f5f0', siderBg: '#1b1f1e' }
  }
}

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
              <Route element={<VaultShell />}>
                <Route path="/vault" element={<HomePage />} />
                <Route path="/vault/credentials/:credentialId" element={<CredentialDetailPage />} />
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
