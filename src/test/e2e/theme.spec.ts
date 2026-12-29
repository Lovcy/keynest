import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { launchApp } from './app-fixture'
import { createVault, fakePassword } from './helpers'

const DARK_BODY = 'rgb(24, 21, 17)'
const LIGHT_BODY = 'rgb(247, 245, 240)'

async function makeRoot(): Promise<string> {
  return fs.mkdtemp(join(tmpdir(), 'keynest-e2e-theme-'))
}

async function cleanRoot(rootDir: string): Promise<void> {
  await fs.rm(rootDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}

async function seedTheme(rootDir: string, theme: 'light' | 'dark'): Promise<void> {
  const userDataDir = join(rootDir, 'userData')
  await fs.mkdir(userDataDir, { recursive: true })
  await fs.writeFile(
    join(userDataDir, 'settings.json'),
    JSON.stringify({ settingsVersion: 2, theme })
  )
}

async function expectResolvedTheme(page: Page, theme: 'light' | 'dark'): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('data-resolved-theme', theme)
  const expected = theme === 'dark' ? DARK_BODY : LIGHT_BODY
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor))
    .toBe(expected)
}

/** antd Radio.Button 的原生 input 不可见，点击外层 label 才可操作。 */
async function chooseTheme(page: Page, name: '浅色' | '深色' | '跟随系统'): Promise<void> {
  await page.locator('.ant-radio-button-wrapper').filter({ hasText: name }).click()
  await expect(page.getByRole('radio', { name })).toBeChecked()
}

test('预置深色主题时启动即为深色', async () => {
  const rootDir = await makeRoot()
  try {
    await seedTheme(rootDir, 'dark')
    const app = await launchApp({ rootDir })
    try {
      await expect(app.page.locator('html')).toHaveAttribute('data-theme', 'dark')
      await expectResolvedTheme(app.page, 'dark')
    } finally {
      await app.close()
    }
  } finally {
    await cleanRoot(rootDir)
  }
})

test('设置页切换深浅色立即生效', async () => {
  const rootDir = await makeRoot()
  const password = fakePassword()
  try {
    await seedTheme(rootDir, 'light')
    const app = await launchApp({ rootDir })
    try {
      await createVault(app, {
        path: app.pathFor('theme-switch.vault'),
        name: '主题测试库',
        password
      })
      await app.page.getByRole('link', { name: '设置' }).click()

      await chooseTheme(app.page, '深色')
      await expect(app.page.getByText('设置已保存')).toBeVisible()
      await expectResolvedTheme(app.page, 'dark')
      await expect(app.page.locator('html')).toHaveAttribute('data-theme', 'dark')

      await chooseTheme(app.page, '浅色')
      await expectResolvedTheme(app.page, 'light')
      await expect(app.page.locator('html')).toHaveAttribute('data-theme', 'light')
    } finally {
      await app.close()
    }
  } finally {
    await cleanRoot(rootDir)
  }
})

test('深色主题重启后保持', async () => {
  const rootDir = await makeRoot()
  const password = fakePassword()
  try {
    await seedTheme(rootDir, 'light')
    const first = await launchApp({ rootDir })
    try {
      await createVault(first, {
        path: first.pathFor('theme-persist.vault'),
        name: '持久主题库',
        password
      })
      await first.page.getByRole('link', { name: '设置' }).click()
      await chooseTheme(first.page, '深色')
      await expect(first.page.getByText('设置已保存')).toBeVisible()
      await expectResolvedTheme(first.page, 'dark')
    } finally {
      await first.close()
    }

    const second = await launchApp({ rootDir })
    try {
      await expect(second.page.locator('html')).toHaveAttribute('data-theme', 'dark')
      await expectResolvedTheme(second.page, 'dark')
    } finally {
      await second.close()
    }
  } finally {
    await cleanRoot(rootDir)
  }
})

test('深色下图标 Tooltip 文案为白色', async () => {
  const rootDir = await makeRoot()
  const password = fakePassword()
  try {
    await seedTheme(rootDir, 'dark')
    const app = await launchApp({ rootDir })
    try {
      await createVault(app, {
        path: app.pathFor('tooltip.vault'),
        name: '提示测试库',
        password
      })

      await app.page.getByRole('button', { name: '网格视图' }).hover()
      const tooltip = app.page.locator('.ant-tooltip')
      await expect(tooltip).toBeVisible()
      const color = await tooltip
        .locator('.ant-tooltip-inner')
        .evaluate((element) => getComputedStyle(element).color)
      expect(color).toBe('rgb(255, 255, 255)')
    } finally {
      await app.close()
    }
  } finally {
    await cleanRoot(rootDir)
  }
})
