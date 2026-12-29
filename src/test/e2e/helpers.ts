import { randomBytes } from 'node:crypto'
import { expect } from '@playwright/test'
import type { TestApp } from './app-fixture'

export interface DialogPaths {
  save?: string[]
  open?: string[]
}

export function fakePassword(): string {
  return `E2E-${randomBytes(8).toString('hex')}`
}

export async function stubDialogs(app: TestApp, paths: DialogPaths): Promise<void> {
  await app.electron.evaluate(
    ({ dialog }, queue) => {
      const target = dialog as unknown as {
        showSaveDialog: () => Promise<{ canceled: boolean; filePath?: string }>
        showOpenDialog: () => Promise<{ canceled: boolean; filePaths?: string[] }>
      }
      const state = globalThis as unknown as {
        __pwDialogPaths?: { save: string[]; open: string[] }
      }
      state.__pwDialogPaths = {
        save: [...(queue.save ?? [])],
        open: [...(queue.open ?? [])]
      }
      target.showSaveDialog = async () => {
        const filePath = state.__pwDialogPaths?.save.shift()
        return filePath ? { canceled: false, filePath } : { canceled: true }
      }
      target.showOpenDialog = async () => {
        const filePath = state.__pwDialogPaths?.open.shift()
        return filePath ? { canceled: false, filePaths: [filePath] } : { canceled: true }
      }
    },
    { save: paths.save ?? [], open: paths.open ?? [] }
  )
}

export async function createVault(
  app: TestApp,
  options: { path: string; name: string; password: string }
): Promise<void> {
  await stubDialogs(app, { save: [options.path] })
  await app.page.getByRole('button', { name: '创建密码库' }).click()
  await app.page.locator('#name').fill(options.name)
  await app.page.locator('#password').fill(options.password)
  await app.page.locator('#confirmPassword').fill(options.password)
  await app.page.getByRole('button', { name: '选择位置并创建' }).click()

  await expect(app.page.getByRole('heading', { name: options.name })).toBeVisible()
}

export async function closeVault(app: TestApp): Promise<void> {
  // 侧栏不再提供「关闭密码库」：先锁定，再在锁定页关闭。
  await app.page.getByRole('button', { name: '锁定' }).click()
  await expect(app.page.getByRole('heading', { name: '密码库已锁定' })).toBeVisible()
  await app.page.getByRole('button', { name: '关闭密码库' }).click()
  await expect(app.page.getByRole('button', { name: '创建密码库' })).toBeVisible()
}

export async function openVaultFile(app: TestApp, path: string): Promise<void> {
  await stubDialogs(app, { open: [path] })
  await app.page.getByRole('button', { name: '打开已有密码库' }).click()
  await app.page.getByRole('button', { name: '选择密码库文件' }).click()
  await expect(app.page.getByText(`已选择：${path}`)).toBeVisible()
}

export async function submitPassword(app: TestApp, password: string): Promise<void> {
  await app.page.getByPlaceholder('输入主密码').fill(password)
  await app.page.getByRole('button', { name: '解锁密码库' }).click()
}

export async function addCredential(
  app: TestApp,
  options: { name: string; url?: string; username?: string; password: string }
): Promise<void> {
  const page = app.page
  await page.getByRole('button', { name: '添加凭据' }).click()
  await page.getByLabel('凭据名称').fill(options.name)
  if (options.url) await page.getByLabel('网址').fill(options.url)
  await page.getByRole('button', { name: '添加账号项' }).click()
  if (options.username) await page.getByLabel('账号项 1 用户名').fill(options.username)
  await page.getByLabel('账号项 1 密码').fill(options.password)
  await page.getByRole('button', { name: /^保\s*存$/ }).click()
  await expect(page.getByText(options.name).first()).toBeVisible()
}
