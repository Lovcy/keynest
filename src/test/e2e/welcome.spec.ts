import { expect, test } from '@playwright/test'
import { launchApp } from './app-fixture'

test('启动后显示欢迎页并使用临时数据目录', async () => {
  const app = await launchApp()
  try {
    await expect(app.page.getByRole('button', { name: '创建密码库' })).toBeVisible()
    await expect(app.page.getByRole('button', { name: '打开已有密码库' })).toBeVisible()
    await expect(app.page.getByText('最近密码库')).toHaveCount(0)

    const userDataDir = await app.electron.evaluate(({ app: electronApp }) =>
      electronApp.getPath('userData')
    )
    expect(userDataDir).toBe(app.userDataDir)
  } finally {
    await app.close()
  }
})
