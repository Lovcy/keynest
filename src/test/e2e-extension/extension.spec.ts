import { chromium, expect, test, type BrowserContext } from '@playwright/test'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { addCredential, createVault } from '../e2e/helpers'
import {
  bridgeEnv,
  extensionPath,
  HOST_REGISTRY_KEYS,
  hostManifestExists,
  launchPackagedApp,
  removeHostManifest,
  startLoginServer,
  type PackagedTestApp
} from './fixture'

const EXTENSION_ID = 'mielldfebdgoddhhejpplibmmkooaink'
const MASTER_PASSWORD = 'E2E-master-password'
const USERNAME = 'alice'
const SECRET = 'E2E-secret-password'

test.describe.configure({ mode: 'serial' })

test('扩展查询匹配凭据并填充登录表单', async () => {
  const { server, port } = await startLoginServer()
  let app: PackagedTestApp | null = null
  let context: BrowserContext | null = null
  let browserDir: string | null = null

  try {
    app = await launchPackagedApp()
    await createVault(app, {
      path: app.pathFor('extension-e2e.vault'),
      name: '扩展测试库',
      password: MASTER_PASSWORD
    })
    await addCredential(app, {
      name: '示例站点',
      url: `http://127.0.0.1:${port}`,
      username: USERNAME,
      password: SECRET
    })

    for (const key of HOST_REGISTRY_KEYS) {
      expect(hostManifestExists(key), `应用应注册 ${key}`).toBe(true)
    }

    const extensionDir = extensionPath()
    browserDir = await fs.mkdtemp(join(tmpdir(), 'keynest-ext-browser-'))
    context = await chromium.launchPersistentContext(browserDir, {
      headless: process.env['KEYNEST_E2E_HEADLESS'] === '1',
      env: bridgeEnv(app.userDataDir),
      args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`]
    })

    const loginPage = await context.newPage()
    await loginPage.goto(`http://127.0.0.1:${port}/login`)

    // 以标签页方式打开 popup：真实使用时由工具栏图标打开，活动标签页即目标页面。
    const popupPage = await context.newPage()
    await popupPage.goto(`chrome-extension://${EXTENSION_ID}/popup.html`)

    await expect(popupPage.getByTestId('match-name')).toHaveText('示例站点')
    await expect(popupPage.getByTestId('match-username')).toHaveText(USERNAME)

    await popupPage.getByTestId('match-button').click()
    await expect(popupPage.getByTestId('confirm-name')).toHaveText('示例站点')

    await popupPage.getByTestId('confirm-button').click()

    await expect(loginPage.locator('input[name="username"]')).toHaveValue(USERNAME)
    await expect(loginPage.locator('input[name="password"]')).toHaveValue(SECRET)
  } finally {
    // 带扩展的持久上下文偶尔会卡在 close 上，超时后继续清理，避免整个用例挂死。
    await Promise.race([
      context?.close() ?? Promise.resolve(),
      new Promise((resolveTimeout) => {
        setTimeout(resolveTimeout, 10_000)
      })
    ])
    await app?.close()
    removeHostManifest()
    if (browserDir !== null) {
      await fs.rm(browserDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    }
    await new Promise<void>((resolveClose) => {
      server.close(() => resolveClose())
    })
  }

  for (const key of HOST_REGISTRY_KEYS) {
    expect(hostManifestExists(key), `E2E 结束后应删除 ${key}`).toBe(false)
  }
})
