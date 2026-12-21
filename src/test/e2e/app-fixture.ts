import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, type ElectronApplication, type Page } from 'playwright'

export interface TestApp {
  electron: ElectronApplication
  page: Page
  rootDir: string
  userDataDir: string
  vaultDir: string
  pathFor: (name: string) => string
  close: () => Promise<void>
}

export interface LaunchAppOptions {
  rootDir?: string
}

function cleanEnvironment(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)
  )
}

export async function launchApp(options: LaunchAppOptions = {}): Promise<TestApp> {
  const directory = options.rootDir ?? (await fs.mkdtemp(join(tmpdir(), 'password-workbench-e2e-')))
  const userDataDir = join(directory, 'userData')
  const vaultDir = join(directory, 'vaults')
  await fs.mkdir(userDataDir, { recursive: true })
  await fs.mkdir(vaultDir, { recursive: true })

  const electronApp = await electron.launch({
    args: ['.'],
    cwd: resolve('.'),
    env: {
      ...cleanEnvironment(),
      PW_E2E_USER_DATA_DIR: userDataDir
    },
    timeout: 60_000
  })
  const page = await electronApp.firstWindow()
  await page.waitForLoadState('domcontentloaded')

  return {
    electron: electronApp,
    page,
    rootDir: directory,
    userDataDir,
    vaultDir,
    pathFor: (name) => join(vaultDir, name),
    close: async () => {
      try {
        await electronApp.close()
      } finally {
        if (!options.rootDir) {
          await fs.rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
        }
      }
    }
  }
}
