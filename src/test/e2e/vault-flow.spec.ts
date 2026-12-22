import { expect, test } from '@playwright/test'
import { launchApp } from './app-fixture'
import { closeVault, createVault, fakePassword, openVaultFile, submitPassword } from './helpers'

test('创建密码库后可关闭重开，错误密码保持锁定，正确密码进入工作台', async () => {
  const app = await launchApp()
  const password = fakePassword()
  const vaultName = 'M8 E2E 密码库'
  const vaultPath = app.pathFor('smoke.vault')

  try {
    await createVault(app, { path: vaultPath, name: vaultName, password })
    await closeVault(app)

    await openVaultFile(app, vaultPath)
    await submitPassword(app, `${password}-wrong`)
    await expect(app.page.getByText('密码错误或文件已损坏')).toBeVisible()
    await expect(app.page.getByRole('heading', { name: vaultName })).toHaveCount(0)

    await submitPassword(app, password)
    await expect(app.page.getByRole('heading', { name: vaultName })).toBeVisible()
    await expect(app.page.getByText('已解锁', { exact: true })).toBeVisible()
  } finally {
    await app.close()
  }
})
