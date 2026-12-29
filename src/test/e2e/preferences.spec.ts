import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchApp } from './app-fixture'
import { addCredential, createVault, fakePassword, submitPassword } from './helpers'

test('网格视图选择在重启后保持', async () => {
  const rootDir = await fs.mkdtemp(join(tmpdir(), 'keynest-e2e-pref-'))
  const password = fakePassword()
  try {
    const first = await launchApp({ rootDir })
    try {
      await createVault(first, {
        path: first.pathFor('preference.vault'),
        name: '偏好测试库',
        password
      })
      await addCredential(first, {
        name: '偏好凭据',
        username: 'demo@example.test',
        password: 'demo-password-123'
      })
      // 等待防抖保存落盘，避免重启后凭据缺失导致空态。
      await first.page.waitForTimeout(800)

      await first.page.getByRole('button', { name: '网格视图' }).click()
      await expect(first.page.locator('.credential-grid')).toBeVisible()

      const settings = await fs.readFile(join(rootDir, 'userData', 'settings.json'), 'utf8')
      expect(settings).toContain('"homeViewMode":"grid"')
    } finally {
      await first.close()
    }

    const second = await launchApp({ rootDir })
    try {
      await expect(second.page.getByRole('heading', { name: '密码库已锁定' })).toBeVisible()
      await submitPassword(second, password)
      await expect(second.page.locator('.credential-grid')).toBeVisible()
    } finally {
      await second.close()
    }
  } finally {
    await fs.rm(rootDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
})
