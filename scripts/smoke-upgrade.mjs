import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from '@playwright/test'

const executablePath = resolve('dist/win-unpacked/password-workbench.exe')
const legacyTestPath = 'src/test/integration/legacy-vault-format.test.ts'
const password = `Legacy-${randomUUID()}`
const vaultName = '旧版兼容库'

function cleanEnvironment(overrides) {
  return {
    ...Object.fromEntries(Object.entries(process.env).filter((entry) => entry[1] !== undefined)),
    ...overrides
  }
}

async function main() {
  const tempDir = await mkdtemp(join(tmpdir(), 'password-workbench-upgrade-'))
  const fixturePath = join(tempDir, 'legacy-0.1.0.vault')
  await mkdir(tempDir, { recursive: true })

  const generated = spawnSync('npm', ['run', 'test', '--', legacyTestPath, '--reporter=dot'], {
    cwd: resolve('.'),
    env: {
      ...process.env,
      PW_LEGACY_VAULT_PATH: fixturePath,
      PW_LEGACY_VAULT_PASSWORD: password
    },
    stdio: 'inherit',
    shell: true
  })
  if (generated.status !== 0) throw new Error('旧版格式夹具生成失败')

  const fixtureStat = await stat(fixturePath)
  if (fixtureStat.size <= 0) throw new Error('旧版格式夹具为空')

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
      version: electronApp.getVersion(),
      userData: electronApp.getPath('userData')
    }))
    if (!runtime.isPackaged) throw new Error('解包产物未以 packaged 模式运行')
    if (!runtime.userData.startsWith(tempDir)) {
      throw new Error('userData 未隔离到临时目录')
    }

    await app.evaluate(({ dialog }, targetPath) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [targetPath] })
    }, fixturePath)

    const page = await app.firstWindow()
    await page.waitForLoadState('domcontentloaded')
    await page.getByRole('button', { name: '打开已有密码库' }).click()
    await page.getByRole('button', { name: '选择密码库文件' }).click()
    await page.getByText(`已选择：${fixturePath}`).waitFor()
    await page.getByPlaceholder('输入主密码').fill(password)
    await page.getByRole('button', { name: '解锁密码库' }).click()
    await page.getByRole('heading', { name: vaultName }).waitFor()

    console.log(
      JSON.stringify(
        {
          executable: 'dist/win-unpacked/password-workbench.exe',
          version: runtime.version,
          legacyAppVersion: '0.1.0',
          openedInPackagedApp: true,
          unlocked: true,
          vaultPayloadSchemaVersion: 2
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
