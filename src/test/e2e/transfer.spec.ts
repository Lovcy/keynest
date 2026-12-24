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

test('第三方 CSV 导入先预览再合并，失败行可见', async () => {
  const app = await launchApp()
  const csvPath = app.pathFor('chrome-export.csv')
  const csv = [
    'name,url,username,password,note',
    'CSV 示例站点,https://csv.example.test/login,csv-user,csv-secret,CSV 备注',
    '坏行,只有,三列'
  ].join('\n')

  try {
    await createVault(app, {
      path: app.pathFor('csv-target.vault'),
      name: 'E2E CSV 导入目标',
      password: fakePassword()
    })
    await expect(app.page.getByText('还没有凭据')).toBeVisible()
    await fs.writeFile(csvPath, csv)

    await stubDialogs(app, { open: [csvPath] })
    await app.page.getByRole('button', { name: /导入 \/ 导出/ }).click()
    await app.page.getByRole('tab', { name: '导入' }).click()
    await app.page.getByRole('radio', { name: /Chrome\/Edge\/Firefox 导出的 CSV/ }).click()
    await app.page.getByRole('button', { name: '选择 CSV 文件' }).click()
    await expect(app.page.getByText(csvPath)).toBeVisible()

    await app.page.getByRole('button', { name: '解析并预览' }).click()
    await expect(app.page.getByText('解析结果')).toBeVisible()
    await expect(
      app.page.getByText(/凭据 1 条 · 账号项 1 个 · 分类 0 个 · 失败 1 行/)
    ).toBeVisible()
    await expect(app.page.getByTestId('import-failures')).toContainText('字段数量与表头不一致')
    await expect(app.page.getByText('第三方导入只合并到当前密码库')).toBeVisible()

    await app.page.getByRole('button', { name: '应用导入' }).click()
    await expect(app.page.getByText('导入完成')).toBeVisible()
    await expect(app.page.getByTestId('import-result')).toContainText('失败 1 行')

    await app.page.keyboard.press('Escape')
    await expect(app.page.getByText('CSV 示例站点').first()).toBeVisible()
    await expect(app.page.getByText('csv-secret')).toHaveCount(0)
  } finally {
    await app.close()
  }
})
