import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from '@playwright/test'

const executablePath = resolve('dist/win-unpacked/password-workbench.exe')
const vaultName = '交付冒烟库'

function cleanEnvironment(overrides) {
  return {
    ...Object.fromEntries(Object.entries(process.env).filter((entry) => entry[1] !== undefined)),
    ...overrides
  }
}

async function main() {
  const tempDir = await mkdtemp(join(tmpdir(), 'password-workbench-packaged-'))
  const vaultDir = join(tempDir, 'vaults')
  const vaultPath = join(vaultDir, 'smoke.vault')
  await mkdir(vaultDir, { recursive: true })

  let app
  try {
    app = await electron.launch({
      executablePath,
      args: [`--user-data-dir=${join(tempDir, 'userData')}`],
      env: cleanEnvironment({
        APPDATA: join(tempDir, 'appdata'),
        LOCALAPPDATA: join(tempDir, 'localappdata')
      }),
      timeout: 60_000
    })

    const runtime = await app.evaluate(({ app: electronApp }) => ({
      isPackaged: electronApp.isPackaged,
      userData: electronApp.getPath('userData'),
      version: electronApp.getVersion()
    }))
    if (!runtime.isPackaged) throw new Error('解包产物未以 packaged 模式运行')
    if (!runtime.userData.startsWith(tempDir)) {
      throw new Error(`userData 未隔离到临时目录：${runtime.userData}`)
    }

    const page = await app.firstWindow()
    await page.waitForLoadState('domcontentloaded')
    await page.getByRole('button', { name: '创建密码库' }).waitFor()

    await app.evaluate(({ dialog }, targetPath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: targetPath })
    }, vaultPath)

    await page.getByRole('button', { name: '创建密码库' }).click()
    await page.locator('#name').fill(vaultName)
    const password = `Packaged-${randomUUID()}`
    await page.locator('#password').fill(password)
    await page.locator('#confirmPassword').fill(password)
    await page.getByRole('button', { name: '选择位置并创建' }).click()
    await page.getByRole('heading', { name: vaultName }).waitFor()

    const vaultStat = await stat(vaultPath)
    if (vaultStat.size <= 0) throw new Error('密码库文件为空')

    console.log(
      JSON.stringify(
        {
          executable: 'dist/win-unpacked/password-workbench.exe',
          version: runtime.version,
          welcome: true,
          createVault: true,
          vaultSizeBytes: vaultStat.size,
          isolatedUserData: true
        },
        null,
        2
      )
    )
  } finally {
    if (app) await app.close()
    await rm(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
}

await main()
