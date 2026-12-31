import { expect, test } from '@playwright/test'
import { launchApp } from './app-fixture'
import { addCredential, createVault, fakePassword } from './helpers'

test('备份中心：自动备份开关、触发规则、下次备份时间与关系标注', async () => {
  const app = await launchApp()
  const page = app.page
  try {
    await createVault(app, {
      path: app.pathFor('backup.vault'),
      name: '备份测试库',
      password: fakePassword()
    })
    await addCredential(app, {
      name: '示例凭据',
      username: 'demo@example.test',
      password: 'demo-password-123'
    })
    // 等待防抖保存落盘并调度自动备份。
    await page.waitForTimeout(800)

    await page.getByRole('link', { name: '备份中心' }).click()
    await expect(page.getByRole('heading', { name: '备份中心' })).toBeVisible()

    const autoBackupSwitch = page.getByRole('switch', { name: '自动备份' })
    await expect(autoBackupSwitch).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByText(/触发规则：每次保存后延迟 5 分钟生成备份/)).toBeVisible()
    await expect(page.getByText(/下次备份：/)).toBeVisible()

    // 关闭后不再展示触发规则与下次备份时间。
    await autoBackupSwitch.click()
    await expect(page.getByText(/自动备份已关闭/)).toBeVisible()
    await expect(page.getByText(/触发规则/)).toHaveCount(0)
    await expect(page.getByText(/下次备份/)).toHaveCount(0)

    // 重新开启后恢复展示。
    await autoBackupSwitch.click()
    await expect(page.getByText(/自动备份已开启/)).toBeVisible()
    await expect(page.getByText(/触发规则/)).toBeVisible()

    // 手动备份：列表出现一行，标记为与当前密码库一致。
    await page.getByRole('button', { name: '立即备份' }).first().click()
    await expect(page.getByText('与当前库一致', { exact: true })).toHaveCount(1)
    await expect(page.getByText('未校验', { exact: true })).toHaveCount(1)

    // 再保存一次后，已有备份与当前密码库不再一致。
    await page.getByRole('link', { name: '工作台' }).click()
    await addCredential(app, {
      name: '第二个凭据',
      username: 'second@example.test',
      password: 'second-password-456'
    })
    await page.waitForTimeout(800)
    await page.getByRole('link', { name: '备份中心' }).click()

    await expect(page.getByText('备份后有修改', { exact: true })).toHaveCount(1)
    await expect(page.getByText('与当前库一致', { exact: true })).toHaveCount(0)
  } finally {
    await app.close()
  }
})
