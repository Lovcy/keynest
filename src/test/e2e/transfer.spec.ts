import { promises as fs } from 'node:fs'
import { expect, test } from '@playwright/test'
import { launchApp } from './app-fixture'
import { addCredential, closeVault, createVault, fakePassword, stubDialogs } from './helpers'

test('加密导出、错误密码导入与正确导入恢复凭据', async () => {
  const app = await launchApp()
  const sourcePassword = fakePassword()
  const exportPassword = fakePassword()
  const credentialSecret = fakePassword()
  const credentialName = '导出测试凭据'
  const exportPath = app.pathFor('export.vault')

  try {
    await createVault(app, {
      path: app.pathFor('source.vault'),
      name: 'E2E 导出源',
      password: sourcePassword
    })
    await addCredential(app, {
      name: credentialName,
      url: 'https://example.test/export',
      username: 'bob@example.test',
      password: credentialSecret
    })

    await stubDialogs(app, { save: [exportPath] })
    await app.page.getByRole('button', { name: /导入 \/ 导出/ }).click()
    await app.page.getByRole('button', { name: '选择保存位置' }).click()
    await app.page.getByRole('textbox', { name: '导出密码', exact: true }).fill(exportPassword)
    await app.page.getByRole('textbox', { name: '确认导出密码', exact: true }).fill(exportPassword)
    await app.page.getByRole('button', { name: '开始导出' }).click()
    await expect(app.page.getByText('导出成功')).toBeVisible()
    const exported = await fs.stat(exportPath)
    expect(exported.size).toBeGreaterThan(0)
    await app.page.keyboard.press('Escape')
    await expect(app.page.getByRole('dialog')).toHaveCount(0)

    await closeVault(app)
    await createVault(app, {
      path: app.pathFor('target.vault'),
      name: 'E2E 导入目标',
      password: fakePassword()
    })
    await expect(app.page.getByText('还没有凭据')).toBeVisible()

    await stubDialogs(app, { open: [exportPath] })
    await app.page.getByRole('button', { name: /导入 \/ 导出/ }).click()
    await app.page.getByRole('tab', { name: '导入' }).click()
    await app.page.getByRole('button', { name: '选择导入文件' }).click()

    await app.page.getByLabel('导入文件密码').fill(`${exportPassword}-wrong`)
    await app.page.getByRole('button', { name: '解密并预览' }).click()
    await expect(app.page.getByText('密码错误或文件已损坏')).toBeVisible()
    await expect(app.page.getByText('还没有凭据')).toBeVisible()

    await app.page.getByLabel('导入文件密码').fill(exportPassword)
    await app.page.getByRole('button', { name: '解密并预览' }).click()
    await expect(app.page.getByText('导入文件摘要')).toBeVisible()
    await expect(app.page.getByText(/凭据 1 条/)).toBeVisible()

    await app.page.getByRole('button', { name: '应用导入' }).click()
    await expect(app.page.getByText('导入完成')).toBeVisible()
    await app.page.keyboard.press('Escape')
    await expect(app.page.getByText(credentialName).first()).toBeVisible()
    await expect(app.page.getByText(credentialSecret)).toHaveCount(0)
  } finally {
    await app.close()
  }
})
