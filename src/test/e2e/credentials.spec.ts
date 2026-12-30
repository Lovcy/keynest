import { expect, test } from '@playwright/test'
import { launchApp } from './app-fixture'
import { createVault, fakePassword } from './helpers'

test('凭据创建编辑收藏搜索、锁定清理与删除', async () => {
  const app = await launchApp()
  const vaultPassword = fakePassword()
  const secret = `secret-${fakePassword()}`
  const vaultName = 'E2E 凭据库'
  const originalName = '示例登录'
  const renamed = '示例登录（已编辑）'

  try {
    await createVault(app, {
      path: app.pathFor('credentials.vault'),
      name: vaultName,
      password: vaultPassword
    })
    const page = app.page

    await page.getByRole('button', { name: '添加凭据' }).click()
    await page.getByLabel('凭据名称').fill(originalName)
    await page.getByLabel('网址').fill('https://example.test/login')
    await page.getByRole('button', { name: '添加账号项' }).click()
    await page.getByLabel('账号项 1 用户名').fill('alice@example.test')
    await page.getByLabel('账号项 1 密码').fill(secret)
    await page.getByRole('button', { name: /保\s*存/ }).click()

    await expect(page.getByText(originalName).first()).toBeVisible()
    await expect(page.getByText(secret)).toHaveCount(0)

    const cardAvatarBox = await page
      .locator('[data-testid="credential-card"] .credential-avatar')
      .first()
      .boundingBox()
    // 默认列表视图的头像为 40px；网格视图为 44px。
    expect(cardAvatarBox?.width).toBe(40)
    expect(cardAvatarBox?.height).toBe(40)

    await page
      .getByRole('button', { name: `收藏 ${originalName}` })
      .first()
      .click()
    await expect(page.getByText(`已收藏「${originalName}」`)).toBeVisible()
    await expect(
      page.getByRole('button', { name: `取消收藏 ${originalName}` }).first()
    ).toBeVisible()

    await page.getByText(originalName).first().click()
    const detailHeader = page.locator('.credential-detail-header')
    await expect(detailHeader.getByRole('heading', { name: originalName })).toBeVisible()
    await expect(detailHeader.locator('.credential-avatar')).toHaveCount(0)
    await expect(page.locator('.detail-secret')).toHaveJSProperty('tagName', 'SPAN')

    // 详情页「添加账号项」：打开抽屉、追加一项并滚动定位到新账号项。
    await page.locator('.detail-section-action').click()
    const drawer = page.locator('.credential-form-drawer')
    await expect(drawer).toBeVisible()
    await expect(drawer.locator('.ant-drawer-title')).toHaveText('编辑凭据')
    await expect(drawer.locator('.account-item-card')).toHaveCount(2)
    await expect
      .poll(() =>
        page.evaluate(() => {
          const cards = [...document.querySelectorAll('.credential-form-drawer .account-item-card')]
          const body = document.querySelector('.credential-form-drawer .ant-drawer-body')
          const target = cards.at(-1)
          if (!body || !target) return -1
          return Math.round(target.getBoundingClientRect().top - body.getBoundingClientRect().top)
        })
      )
      .toBeLessThan(200)
    await expect(drawer.getByLabel('账号项 2 名称')).toHaveValue('')
    await drawer.getByRole('button', { name: /取\s*消/ }).click()
    await expect(drawer).toBeHidden()

    await page.getByRole('button', { name: '编辑凭据' }).click()
    await page.getByLabel('凭据名称').fill(renamed)
    await page.getByRole('button', { name: /保\s*存/ }).click()
    await expect(page.getByText(renamed).first()).toBeVisible()
    await page.getByRole('button', { name: '返回工作台' }).click()

    const search = page.getByRole('textbox', { name: '搜索凭据' })
    await search.fill('alice@example.test')
    await expect(page.getByText(renamed).first()).toBeVisible()

    await search.fill(secret)
    await expect(page.getByText('没有匹配的凭据')).toBeVisible()
    await expect(page.getByText(renamed)).toHaveCount(0)

    await page.getByRole('button', { name: /锁\s*定/ }).click()
    await expect(page.getByText('密码库已锁定')).toBeVisible()
    await expect(page.getByText(renamed)).toHaveCount(0)
    await expect(search).toHaveCount(0)

    await page.getByPlaceholder('输入主密码').fill(vaultPassword)
    await page.getByRole('button', { name: '解锁密码库' }).click()
    await expect(page.getByText(renamed).first()).toBeVisible()

    await page.getByText(renamed).first().click()
    await page.getByRole('button', { name: '删除凭据' }).click()
    await expect(page.getByRole('dialog')).toContainText(renamed)
    await page.getByRole('button', { name: /^删\s*除$/ }).click()
    await expect(page.getByText('还没有凭据')).toBeVisible()
    await expect(page.getByText(secret)).toHaveCount(0)
  } finally {
    await app.close()
  }
})
