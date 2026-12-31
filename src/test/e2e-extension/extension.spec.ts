import { chromium, expect, type BrowserContext } from '@playwright/test'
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
  test,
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

test('扩展捕获登录字段并保存到密码库', async () => {
  const { server, port } = await startLoginServer()
  let app: PackagedTestApp | null = null
  let context: BrowserContext | null = null
  let browserDir: string | null = null

  const SAVED_NAME = '浏览器保存站点'
  const SAVED_USERNAME = 'browser-user'
  const SAVED_PASSWORD = 'Browser-secret-001234'

  try {
    app = await launchPackagedApp()
    await createVault(app, {
      path: app.pathFor('extension-save-e2e.vault'),
      name: '扩展保存测试库',
      password: MASTER_PASSWORD
    })

    const extensionDir = extensionPath()
    browserDir = await fs.mkdtemp(join(tmpdir(), 'keynest-ext-save-browser-'))
    context = await chromium.launchPersistentContext(browserDir, {
      headless: process.env['KEYNEST_E2E_HEADLESS'] === '1',
      env: bridgeEnv(app.userDataDir),
      args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`]
    })

    const loginPage = await context.newPage()
    await loginPage.goto(`http://127.0.0.1:${port}/login`)
    await loginPage.locator('input[name="username"]').fill(SAVED_USERNAME)
    await loginPage.locator('input[name="password"]').fill(SAVED_PASSWORD)

    const popupPage = await context.newPage()
    await popupPage.goto(`chrome-extension://${EXTENSION_ID}/popup.html`)

    await expect(popupPage.getByTestId('empty')).toBeVisible()
    await popupPage.getByTestId('open-save-form').click()

    // 捕获预填：用户名与密码来自当前页面登录表单。
    await expect(popupPage.getByTestId('save-username')).toHaveValue(SAVED_USERNAME)
    await expect(popupPage.getByTestId('save-password')).toHaveValue(SAVED_PASSWORD)
    await expect(popupPage.getByTestId('save-url')).toHaveValue(`http://127.0.0.1:${port}`)

    await popupPage.getByTestId('save-name').fill(SAVED_NAME)
    await popupPage.getByTestId('save-tags').fill('E2E')
    await popupPage.getByTestId('save-submit').click()

    await expect(popupPage.getByTestId('result-success')).toHaveText('已保存到钥匣')

    // 桌面端界面是写入者：保存后凭据应立即出现在当前密码库中。
    await expect(app.page.getByText(SAVED_NAME).first()).toBeVisible()

    // 同名冲突：再次保存相同站点与用户名应显示固定提示，且不产生重复数据。
    await popupPage.reload()
    await expect(popupPage.getByTestId('match-name')).toHaveText(SAVED_NAME)
    await popupPage.getByTestId('open-save-form').click()
    await expect(popupPage.getByTestId('save-username')).toHaveValue(SAVED_USERNAME)
    await popupPage.getByTestId('save-name').fill(SAVED_NAME)
    await popupPage.getByTestId('save-submit').click()
    await expect(popupPage.getByTestId('error')).toHaveText('该站点下已存在相同用户名的账号')
  } finally {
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
