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
    await app.page.getByRole('radio', { name: '本应用导出的 .vault' }).click()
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
    await app.page.getByRole('radio', { name: /其他密码管理器导出的 CSV/ }).click()
    await app.page.getByRole('button', { name: '选择 CSV 文件' }).click()
    await expect(app.page.getByText(csvPath)).toBeVisible()

    await app.page.getByRole('button', { name: '解析并预览' }).click()
    await expect(app.page.getByText('解析结果')).toBeVisible()
    await expect(app.page.getByText(/凭据 1 条 · 账号项 1 个 · 失败 1 行/)).toBeVisible()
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

test('Bitwarden CSV 导入展示来源、分组标签与披露说明', async () => {
  const app = await launchApp()
  const csvPath = app.pathFor('bitwarden-export.csv')
  const csv = [
    'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp',
    '工作,1,login,Bitwarden 站点,备注,,,https://bw.example.test,alice,bw-secret,JBSWY3DPEHPK3PXP'
  ].join('\n')

  try {
    await createVault(app, {
      path: app.pathFor('bw-target.vault'),
      name: 'E2E Bitwarden 导入目标',
      password: fakePassword()
    })
    await fs.writeFile(csvPath, csv)

    await stubDialogs(app, { open: [csvPath] })
    await app.page.getByRole('button', { name: /导入 \/ 导出/ }).click()
    await app.page.getByRole('tab', { name: '导入' }).click()
    await app.page.getByRole('radio', { name: /其他密码管理器导出的 CSV/ }).click()
    await app.page.getByRole('button', { name: '选择 CSV 文件' }).click()

    await app.page.getByRole('button', { name: '解析并预览' }).click()
    await expect(app.page.getByTestId('import-source-note')).toContainText('识别来源：Bitwarden')
    await expect(app.page.getByTestId('import-source-note')).toContainText(
      'TOTP 与自定义字段不会被导入'
    )

    await app.page.getByRole('button', { name: '应用导入' }).click()
    await expect(app.page.getByText('导入完成')).toBeVisible()

    await app.page.keyboard.press('Escape')
    await expect(app.page.getByText('Bitwarden 站点').first()).toBeVisible()
    await expect(app.page.getByText('bw-secret')).toHaveCount(0)
  } finally {
    await app.close()
  }
})

test('KeePass CSV 导入后分组映射为标签', async () => {
  const app = await launchApp()
  const csvPath = app.pathFor('keepass-export.csv')
  const csv = [
    'Account,Login Name,Password,Web Site,Comments,Group',
    'KeePass 站点,kp-user,kp-secret,https://kp.example.test,备注,生活'
  ].join('\n')

  try {
    await createVault(app, {
      path: app.pathFor('kp-target.vault'),
      name: 'E2E KeePass 导入目标',
      password: fakePassword()
    })
    await fs.writeFile(csvPath, csv)

    await stubDialogs(app, { open: [csvPath] })
    await app.page.getByRole('button', { name: /导入 \/ 导出/ }).click()
    await app.page.getByRole('tab', { name: '导入' }).click()
    await app.page.getByRole('radio', { name: /其他密码管理器导出的 CSV/ }).click()
    await app.page.getByRole('button', { name: '选择 CSV 文件' }).click()

    await app.page.getByRole('button', { name: '解析并预览' }).click()
    await expect(app.page.getByTestId('import-source-note')).toContainText(
      '识别来源：KeePass / KeePassXC'
    )

    await app.page.getByRole('button', { name: '应用导入' }).click()
    await expect(app.page.getByText('导入完成')).toBeVisible()

    await app.page.keyboard.press('Escape')
    await expect(app.page.getByText('KeePass 站点').first()).toBeVisible()
    await expect(app.page.getByText('kp-secret')).toHaveCount(0)
  } finally {
    await app.close()
  }
})

test('选择原生 .kdbx 文件时提示先导出为 CSV', async () => {
  const app = await launchApp()
  const kdbxPath = app.pathFor('keepass.kdbx')

  try {
    await createVault(app, {
      path: app.pathFor('kdbx-target.vault'),
      name: 'E2E 原生格式目标',
      password: fakePassword()
    })
    await fs.writeFile(kdbxPath, 'not-a-csv')

    await stubDialogs(app, { open: [kdbxPath] })
    await app.page.getByRole('button', { name: /导入 \/ 导出/ }).click()
    await app.page.getByRole('tab', { name: '导入' }).click()
    await app.page.getByRole('radio', { name: /其他密码管理器导出的 CSV/ }).click()

    await app.page.getByRole('button', { name: '选择 CSV 文件' }).click()
    await expect(app.page.getByText(/原生 \.kdbx \/ \.1pux 请先导出为 CSV/)).toBeVisible()
    await expect(app.page.getByText('还没有凭据')).toBeVisible()
  } finally {
    await app.close()
  }
})

test('导出 CSV 模板后可填写并导入，带标签与图标', async () => {
  const app = await launchApp()
  const templatePath = app.pathFor('keynest-template.csv')
  const iconPath = app.pathFor('logo.png')
  const tinyPng = Buffer.from(
    '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415408d763f8cfc000000301010018dd8db00000000049454e44ae426082',
    'hex'
  )

  try {
    await createVault(app, {
      path: app.pathFor('template-target.vault'),
      name: 'E2E 模板目标库',
      password: fakePassword()
    })
    await expect(app.page.getByText('还没有凭据')).toBeVisible()

    // 1. 在导入页导出空白模板
    await stubDialogs(app, { save: [templatePath] })
    await app.page.getByRole('button', { name: /导入 \/ 导出/ }).click()
    await app.page.getByRole('tab', { name: '导入' }).click()
    await app.page.getByRole('button', { name: /导出 CSV 模板/ }).click()
    await expect(app.page.getByText(templatePath)).toBeVisible()
    await expect(app.page.getByText('模板已导出，填写后可在此导入')).toBeVisible()

    const template = await fs.readFile(templatePath, 'utf8')
    expect(template).toBe('\uFEFF名称,网址,用户名,密码,备注,标签,图标\r\n')

    // 2. 填写模板并在同目录放一张图标
    await fs.writeFile(iconPath, tinyPng)
    await fs.writeFile(
      templatePath,
      '\uFEFF名称,网址,用户名,密码,备注,标签,图标\r\n' +
        '模板站点,https://template.example.test,tpl-user,tpl-secret,模板备注,"工作,生活",logo.png\r\n',
      'utf8'
    )

    // 3. 导入页默认选中 CSV，直接解析
    await app.page.getByRole('tab', { name: '导入' }).click()
    await app.page.getByRole('radio', { name: /CSV 文件/ }).click()
    await stubDialogs(app, { open: [templatePath] })
    await app.page.getByRole('button', { name: '选择 CSV 文件' }).click()
    await app.page.getByRole('button', { name: '解析并预览' }).click()

    await expect(app.page.getByTestId('import-source-note')).toContainText('钥匣 CSV 模板')
    await expect(app.page.getByText(/凭据 1 条 · 账号项 1 个 · 失败 0 行/)).toBeVisible()

    // 4. 应用导入后按钮禁用
    await app.page.getByRole('button', { name: '应用导入' }).click()
    await expect(app.page.getByText('导入完成')).toBeVisible()
    await expect(app.page.getByRole('button', { name: /本次导入已完成/ })).toBeDisabled()

    await app.page.keyboard.press('Escape')
    await expect(app.page.getByText('模板站点').first()).toBeVisible()
    await expect(app.page.getByText('tpl-secret')).toHaveCount(0)
  } finally {
    await app.close()
  }
})
