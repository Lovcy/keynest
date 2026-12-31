import { chromium, expect, type BrowserContext } from '@playwright/test'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { addCredential, createVault } from '../e2e/helpers'
import {
  bridgeEnv,
  extensionPath,
  launchPackagedApp,
  startLoginServer,
  test,
  type PackagedTestApp
} from './fixture'

const MASTER_PASSWORD = 'E2E-master-password-smart'
const USERNAME = 'alice'
const SECRET = 'E2E-smart-secret'

const PROMPT_HOST = '#keynest-inline-prompt-host'

/**
 * 动态注册的 content script 只对注册之后打开的页面生效，
 * 因此必须等 service worker 起来再打开登录页。
 */
async function waitForServiceWorker(context: BrowserContext): Promise<void> {
  if (context.serviceWorkers().length > 0) return
  await context.waitForEvent('serviceworker', { timeout: 20_000 })
}

interface ScriptingProbe {
  getRegisteredContentScripts(): Promise<Array<{ id: string }>>
}

/** 动态注册只对注册之后打开的页面生效，必须等注册落定再开页面。 */
async function waitForContentScriptRegistration(context: BrowserContext): Promise<void> {
  const worker = context.serviceWorkers()[0]
  if (!worker) throw new Error('扩展 service worker 未启动')
  const registered = await worker.evaluate(() => {
    const scope = globalThis as unknown as { chrome: { scripting: ScriptingProbe } }
    return (async () => {
      for (let attempt = 0; attempt < 50; attempt += 1) {
        const list = await scope.chrome.scripting.getRegisteredContentScripts()
        if (list.length > 0) return list.map((item) => item.id)
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      return []
    })()
  })
  expect(registered, 'content script 应已注册').not.toHaveLength(0)
}

async function launchBrowser(
  userDataDir: string
): Promise<{ context: BrowserContext; dir: string }> {
  const extensionDir = extensionPath()
  const dir = await fs.mkdtemp(join(tmpdir(), 'keynest-ext-smart-'))
  const context = await chromium.launchPersistentContext(dir, {
    headless: process.env['KEYNEST_E2E_HEADLESS'] === '1',
    env: bridgeEnv(userDataDir),
    args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`]
  })
  return { context, dir }
}

test.describe.configure({ mode: 'serial' })

test('聚焦登录字段直接出现候选列表，点选后填充且不提交表单', async () => {
  const { server, port } = await startLoginServer()
  let app: PackagedTestApp | null = null
  let context: BrowserContext | null = null
  let browserDir: string | null = null

  try {
    app = await launchPackagedApp()
    await createVault(app, {
      path: app.pathFor('smart.vault'),
      name: '智能填充库',
      password: MASTER_PASSWORD
    })
    await addCredential(app, {
      name: '示例站点',
      url: `http://127.0.0.1:${port}`,
      username: USERNAME,
      password: SECRET
    })

    const launched = await launchBrowser(app.userDataDir)
    context = launched.context
    browserDir = launched.dir
    await waitForServiceWorker(context)
    await waitForContentScriptRegistration(context)

    const page = await context.newPage()
    await page.goto(`http://127.0.0.1:${port}/login`)

    // 页面加载阶段不自动查询，也不显示任何浮层。
    await expect(page.locator(PROMPT_HOST)).toHaveCount(0)

    // 账号框与密码框都直接展示候选列表，没有中间入口。
    const host = page.locator(PROMPT_HOST)
    await page.locator('input[name="username"]').click()
    await expect(host).toHaveCount(1)
    await expect(host).toContainText('钥匣 · KeyNest')
    await expect(host).toContainText('1 个账号')
    await expect(host.getByRole('button', { name: /示例站点/ })).toBeVisible()

    // 侧边优先：列表落在字段右侧、与字段顶部对齐，不占用浏览器下拉常驻的下方区域。
    const panelBox = await host.locator('.panel').boundingBox()
    const fieldBox = await page.locator('input[name="username"]').boundingBox()
    expect(panelBox).not.toBeNull()
    expect(fieldBox).not.toBeNull()
    expect(panelBox!.x).toBeGreaterThanOrEqual(fieldBox!.x + fieldBox!.width)
    expect(panelBox!.y).toBeLessThan(fieldBox!.y + fieldBox!.height)

    // 收起后点击密码框可再次唤出。
    await page.keyboard.press('Escape')
    await expect(host).toHaveCount(0)
    await page.locator('input[type="password"]').click()
    await expect(host.getByRole('button', { name: /示例站点/ })).toBeVisible()

    // 点选后填充。
    await host.getByRole('button', { name: /示例站点/ }).click()
    await expect(page.locator('input[type="password"]')).toHaveValue(SECRET)
    await expect(page.locator('input[name="username"]')).toHaveValue(USERNAME)

    // 填充本身不提交表单：仍在登录页。
    expect(page.url()).toContain('/login')

    // 浮层收起。
    await expect(host).toHaveCount(0)
  } finally {
    await context?.close()
    if (browserDir) await fs.rm(browserDir, { recursive: true, force: true, maxRetries: 5 })
    await app?.close()
    await new Promise<void>((resolveClose) => {
      server.close(() => resolveClose())
    })
  }
})

test('无匹配站点时聚焦登录字段不出现候选列表', async () => {
  const { server, port } = await startLoginServer()
  let app: PackagedTestApp | null = null
  let context: BrowserContext | null = null
  let browserDir: string | null = null

  try {
    app = await launchPackagedApp()
    await createVault(app, {
      path: app.pathFor('smart-none.vault'),
      name: '无匹配库',
      password: MASTER_PASSWORD
    })
    // 凭据登记在 127.0.0.1，测试页用 localhost：hostname 不同即不匹配。
    await addCredential(app, {
      name: '示例站点',
      url: `http://127.0.0.1:${port}`,
      username: USERNAME,
      password: SECRET
    })

    const launched = await launchBrowser(app.userDataDir)
    context = launched.context
    browserDir = launched.dir
    await waitForServiceWorker(context)
    await waitForContentScriptRegistration(context)

    const page = await context.newPage()
    await page.goto(`http://localhost:${port}/login`)
    await page.locator('input[type="password"]').click()

    // 等待一小段时间，确认没有出现列表。
    await page.waitForTimeout(1500)
    await expect(page.locator(PROMPT_HOST)).toHaveCount(0)
    await expect(page.locator('input[type="password"]')).toHaveValue('')
  } finally {
    await context?.close()
    if (browserDir) await fs.rm(browserDir, { recursive: true, force: true, maxRetries: 5 })
    await app?.close()
    await new Promise<void>((resolveClose) => {
      server.close(() => resolveClose())
    })
  }
})
