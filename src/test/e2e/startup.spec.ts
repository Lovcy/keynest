import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchApp } from './app-fixture'
import { createVault, fakePassword, submitPassword } from './helpers'

async function makeRoot(): Promise<string> {
  return fs.mkdtemp(join(tmpdir(), 'password-workbench-e2e-startup-'))
}

async function cleanRoot(rootDir: string): Promise<void> {
  await fs.rm(rootDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}

test('重启后自动打开上次密码库，只输入主密码即可进入', async () => {
  const rootDir = await makeRoot()
  const password = fakePassword()
  try {
    const first = await launchApp({ rootDir })
    await createVault(first, {
      path: first.pathFor('startup.vault'),
      name: '启动测试库',
      password
    })
    await first.close()

    const second = await launchApp({ rootDir })
    try {
      await expect(second.page.getByRole('heading', { name: '密码库已锁定' })).toBeVisible()
      await expect(second.page.getByText('当前密码库文件：startup.vault')).toBeVisible()
      await submitPassword(second, password)
      await expect(second.page.getByRole('heading', { name: '启动测试库' })).toBeVisible()
    } finally {
      await second.close()
    }
  } finally {
    await cleanRoot(rootDir)
  }
})

test('上次密码库文件缺失时进入打开密码库页', async () => {
  const rootDir = await makeRoot()
  const password = fakePassword()
  const vaultPath = join(rootDir, 'vaults', 'missing.vault')
  try {
    const first = await launchApp({ rootDir })
    await createVault(first, { path: vaultPath, name: '缺失测试库', password })
    await first.close()
    await fs.rm(vaultPath, { force: true })

    const second = await launchApp({ rootDir })
    try {
      await expect(second.page.getByRole('heading', { name: '打开密码库' })).toBeVisible()
      await expect(second.page.getByText('无法打开上次密码库，请重新选择密码库文件')).toBeVisible()
      await expect(second.page.getByRole('button', { name: '选择密码库文件' })).toBeVisible()
    } finally {
      await second.close()
    }
  } finally {
    await cleanRoot(rootDir)
  }
})
