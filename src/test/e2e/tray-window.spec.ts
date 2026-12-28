import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchApp, type TestApp } from './app-fixture'
import { addCredential, createVault, fakePassword } from './helpers'

async function windowCount(app: TestApp): Promise<number> {
  return app.electron.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
}

async function mainWindowVisible(app: TestApp): Promise<boolean> {
  return app.electron.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0]
    return window ? window.isVisible() : false
  })
}

/** 从主进程侧触发窗口关闭，等价于用户点击 ×，不经过 Playwright 的页面关闭。 */
async function closeMainWindow(app: TestApp): Promise<void> {
  await app.electron.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0]
    if (window) window.close()
  })
}

async function showMainWindow(app: TestApp): Promise<void> {
  await app.electron.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0]
    if (!window) return
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
  })
}

async function readCloseToTray(app: TestApp): Promise<boolean> {
  const result = await app.page.evaluate(() => window.workbench.settings.get())
  if (!result.ok) throw new Error(`settings:get 失败：${result.error.code}`)
  return result.data.settings.closeToTray
}

/** 读取主进程日志，用于确认托盘真的创建成功而不是静默降级。 */
async function readAppLog(app: TestApp): Promise<string> {
  try {
    return await fs.readFile(join(app.userDataDir, 'logs', 'app.log'), 'utf8')
  } catch {
    return ''
  }
}

async function setCloseToTray(app: TestApp, value: boolean): Promise<void> {
  const result = await app.page.evaluate(
    (next) => window.workbench.settings.update({ closeToTray: next }),
    value
  )
  if (!result.ok) throw new Error(`settings:update 失败：${result.error.code}`)
}

test('默认关闭窗口只隐藏到托盘，进程存活且窗口可恢复', async () => {
  const app = await launchApp()
  try {
    expect(await readCloseToTray(app)).toBe(true)

    // 托盘图标本身无法在自动化里观察，用主进程日志确认它确实创建成功。
    await expect
      .poll(async () => (await readAppLog(app)).includes('tray.started'), { timeout: 10_000 })
      .toBe(true)

    await closeMainWindow(app)

    expect(await mainWindowVisible(app)).toBe(false)
    // 窗口只是隐藏，没有被销毁
    expect(await windowCount(app)).toBe(1)

    await showMainWindow(app)
    expect(await mainWindowVisible(app)).toBe(true)
  } finally {
    await app.close()
  }
})

test('关闭托盘开关后点关闭按钮直接退出进程', async () => {
  const app = await launchApp()
  try {
    await setCloseToTray(app, false)
    expect(await readCloseToTray(app)).toBe(false)

    await closeMainWindow(app)

    const child = app.electron.process()
    await expect
      .poll(() => child.exitCode !== null || child.signalCode !== null, { timeout: 15_000 })
      .toBe(true)
  } finally {
    await app.close().catch(() => undefined)
  }
})

test('关闭托盘开关的选择会持久化到下次启动', async () => {
  const rootDir = await fs.mkdtemp(join(tmpdir(), 'keynest-e2e-tray-'))
  try {
    const first = await launchApp({ rootDir })
    await setCloseToTray(first, false)
    await first.close()

    const second = await launchApp({ rootDir })
    try {
      expect(await readCloseToTray(second)).toBe(false)
    } finally {
      await second.close()
    }
  } finally {
    await fs.rm(rootDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
})

test('隐藏窗口不丢弃未保存的凭据修改', async () => {
  const app = await launchApp()
  const password = fakePassword()
  try {
    await createVault(app, {
      path: app.pathFor('tray.vault'),
      name: '托盘测试库',
      password
    })
    await addCredential(app, {
      name: '托盘凭据',
      url: 'https://example.test',
      username: 'e2e-user',
      password: fakePassword()
    })

    await closeMainWindow(app)
    expect(await mainWindowVisible(app)).toBe(false)

    await showMainWindow(app)
    await expect(app.page.getByRole('heading', { name: '托盘测试库' })).toBeVisible()
    await expect(app.page.getByText('托盘凭据').first()).toBeVisible()
  } finally {
    await app.close()
  }
})
