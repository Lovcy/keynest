import { promises as fs } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test as base } from '@playwright/test'
import { _electron as electron, type ElectronApplication, type Page } from 'playwright'
import { BRIDGE_INFO_FILE_NAME, BRIDGE_INFO_PATH_ENV } from '@shared/constants'
import {
  captureHostRegistry,
  createHostRegistryAccess,
  HOST_REGISTRY_KEYS,
  restoreHostRegistry
} from './host-registry'

export { HOST_REGISTRY_KEYS, hostManifestExists, removeHostManifest } from './host-registry'

/**
 * 每个 worker 启动时快照真实注册表，结束时无条件恢复。
 *
 * 应用每次启动都会用临时 userData 重写注册表；一旦用例失败或被中断，
 * 临时 manifest 已经删除、注册表仍指向它。不恢复就会让开发机的浏览器扩展
 * 持续报 "Specified native messaging host not found"。
 */
/* eslint-disable @typescript-eslint/no-empty-object-type -- Playwright 的 extend 把 worker fixture 放在第二个类型参数，这里没有 test fixture，第一个只能留空。 */
export const test = base.extend<{}, { hostRegistrySnapshot: void }>({
  hostRegistrySnapshot: [
    // eslint-disable-next-line no-empty-pattern -- fixture 签名固定为 (fixtures, use)，本次用不到 fixtures。
    async ({}, use) => {
      const access = createHostRegistryAccess()
      const snapshot = captureHostRegistry(HOST_REGISTRY_KEYS, access)
      await use(undefined)
      restoreHostRegistry(snapshot, access)
    },
    // as const：字面量在可变对象里会被推成 string，导致 scope 无法匹配 worker。
    { scope: 'worker', auto: true } as const
  ]
})

const LOGIN_PAGE = `<!doctype html>
<html lang="zh-CN">
  <head><meta charset="utf-8" /><title>登录</title></head>
  <body>
    <form action="/submit" method="post">
      <input type="text" name="username" autocomplete="username" />
      <input type="password" name="password" autocomplete="current-password" />
      <button type="submit">登录</button>
    </form>
  </body>
</html>`

export interface PackagedTestApp {
  electron: ElectronApplication
  page: Page
  rootDir: string
  userDataDir: string
  vaultDir: string
  pathFor: (name: string) => string
  close: () => Promise<void>
}

export function packagedExePath(): string {
  return resolve('dist/win-unpacked/keynest.exe')
}

export function extensionPath(): string {
  return resolve('dist-extension')
}

function cleanEnv(overrides: Record<string, string>): Record<string, string> {
  return {
    ...Object.fromEntries(
      Object.entries(process.env).filter(
        (entry): entry is [string, string] => entry[1] !== undefined
      )
    ),
    ...overrides
  }
}

/**
 * host 进程由浏览器启动，读不到应用实例的 `--user-data-dir`，
 * 因此用环境变量把 bridge.json 的路径同时告诉应用与浏览器（host 继承浏览器环境）。
 */
export function bridgeEnv(userDataDir: string): Record<string, string> {
  return cleanEnv({
    [BRIDGE_INFO_PATH_ENV]: join(userDataDir, BRIDGE_INFO_FILE_NAME)
  })
}

/** 启动打包后的应用，userData 指向临时目录，避免污染真实配置。 */
export async function launchPackagedApp(
  options: { userDataDir?: string } = {}
): Promise<PackagedTestApp> {
  const rootDir = options.userDataDir ?? (await fs.mkdtemp(join(tmpdir(), 'keynest-ext-e2e-')))
  const userDataDir = options.userDataDir ?? join(rootDir, 'userData')
  const vaultDir = join(rootDir, 'vaults')
  await fs.mkdir(userDataDir, { recursive: true })
  await fs.mkdir(vaultDir, { recursive: true })

  const electronApp = await electron.launch({
    executablePath: packagedExePath(),
    args: [`--user-data-dir=${userDataDir}`],
    env: bridgeEnv(userDataDir),
    timeout: 60_000
  })
  const page = await electronApp.firstWindow()
  await page.waitForLoadState('domcontentloaded')

  return {
    electron: electronApp,
    page,
    rootDir,
    userDataDir,
    vaultDir,
    pathFor: (name) => join(vaultDir, name),
    close: async () => {
      try {
        await electronApp.close()
      } finally {
        if (options.userDataDir === undefined) {
          await fs.rm(rootDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
        }
      }
    }
  }
}

export async function startLoginServer(): Promise<{ server: Server; port: number }> {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    response.end(LOGIN_PAGE)
  })
  await new Promise<void>((resolveListen) => {
    server.listen(0, '127.0.0.1', resolveListen)
  })

  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('无法获取登录服务端口')
  return { server, port: address.port }
}
