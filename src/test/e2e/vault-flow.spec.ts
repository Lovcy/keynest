import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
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

test('修改主密码后自动锁定，旧密码失效且新密码可解锁', async () => {
  const app = await launchApp()
  const password = fakePassword()
  const newPassword = fakePassword()
  const vaultName = 'M8 改密 E2E 密码库'

  try {
    await createVault(app, { path: app.pathFor('rekey.vault'), name: vaultName, password })
    await app.page.getByRole('link', { name: '设置' }).click()
    await app.page.getByLabel('当前主密码').fill(password)
    await app.page.getByLabel('新主密码', { exact: true }).fill(newPassword)
    await app.page.getByLabel('确认新主密码').fill(newPassword)
    await app.page.getByRole('button', { name: '修改主密码' }).click()

    await expect(app.page.getByText('主密码已更新')).toBeVisible()
    await expect(app.page.getByRole('heading', { name: '密码库已锁定' })).toBeVisible()
    await expect(app.page.getByText('主密码已修改，请使用新主密码解锁')).toBeVisible()

    await submitPassword(app, password)
    await expect(app.page.getByText('密码错误或文件已损坏')).toBeVisible()

    await submitPassword(app, newPassword)
    await expect(app.page.getByRole('heading', { name: vaultName })).toBeVisible()
    await expect(app.page.getByText('主密码已修改，请使用新主密码解锁')).toHaveCount(0)
  } finally {
    await app.close()
  }
})

test('设置页关于卡片显示应用版本与扩展版本', async () => {
  const app = await launchApp()
  const version = (JSON.parse(readFileSync(resolve('package.json'), 'utf8')) as { version: string })
    .version

  try {
    await createVault(app, {
      path: app.pathFor('about.vault'),
      name: '关于 E2E 密码库',
      password: fakePassword()
    })
    await app.page.getByRole('link', { name: '设置' }).click()

    await expect(app.page.getByTestId('about-app-version')).toHaveText(version)
    await expect(app.page.getByTestId('about-extension-version')).toHaveText(version)
    await expect(app.page.getByTestId('about-version-status')).toHaveText('一致')
  } finally {
    await app.close()
  }
})
