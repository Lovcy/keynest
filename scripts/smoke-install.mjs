import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from '@playwright/test'

const PRODUCT_NAME = 'KeyNest'
const INSTALLER_PATTERN = /^KeyNest-Setup-.*\.exe$/
const VAULT_NAME = '安装验收库'
const BRIDGE_MANIFEST_NAME = 'com.keynest.app.bridge'
const BRIDGE_REGISTRY_KEYS = [
  `HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${BRIDGE_MANIFEST_NAME}`,
  `HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts\\${BRIDGE_MANIFEST_NAME}`
]
const UNINSTALL_ROOT = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall'

function cleanEnvironment(overrides) {
  return {
    ...Object.fromEntries(Object.entries(process.env).filter((entry) => entry[1] !== undefined)),
    ...overrides
  }
}

function findInstaller() {
  const distDir = resolve('dist')
  let entries
  try {
    entries = readdirSync(distDir)
  } catch {
    throw new Error('未找到 dist 目录，请先运行 npm run dist')
  }
  const name = entries.find((entry) => INSTALLER_PATTERN.test(entry))
  if (!name) throw new Error('dist/ 下没有找到 KeyNest-Setup-*.exe，请先运行 npm run dist')
  return join(distDir, name)
}

function runInstaller(installerPath, installDir) {
  // /D= 必须是最后一个参数、绝对路径且不加引号，否则 NSIS 会忽略它。
  const result = spawnSync(installerPath, ['/S', `/D=${installDir}`], {
    stdio: 'inherit',
    windowsHide: true,
    timeout: 300_000
  })
  if (result.status !== 0) throw new Error(`静默安装失败，退出码 ${result.status}`)
  const exe = join(installDir, 'keynest.exe')
  if (!existsSync(exe)) throw new Error(`安装后未找到 ${exe}`)
  return exe
}

function runPowerShell(script) {
  // -EncodedCommand 走 Base64 + UTF-16LE，避免复杂脚本在 Windows 命令行里被引号/管道拆解。
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  return spawnSync('powershell', ['-NoProfile', '-EncodedCommand', encoded], {
    encoding: 'utf8',
    windowsHide: true
  })
}

function findUninstallEntry() {
  const script = [
    `Get-ChildItem '${UNINSTALL_ROOT}' | ForEach-Object {`,
    '  $p = Get-ItemProperty $_.PSPath;',
    `  if ($p.DisplayName -like '${PRODUCT_NAME}*') { $_.PSChildName + '|' + $p.DisplayName + '|' + [string]$p.UninstallString }`,
    '}'
  ].join(' ')
  const result = runPowerShell(script)
  const line = result.stdout
    .split(/\r?\n/)
    .map((value) => value.trim())
    .find((value) => value.length > 0)
  if (!line) throw new Error(`未找到 ${PRODUCT_NAME} 的卸载注册表项`)
  const [key, displayName, uninstallString] = line.split('|')
  return { key, displayName, uninstallString }
}

function runUninstaller(uninstallString) {
  // UninstallString 形如 `"C:\...\Uninstall keynest.exe" /currentuser`
  const match = /^"([^"]+)"\s*(.*)$/.exec(uninstallString)
  const executable = match ? match[1] : uninstallString.split(/\s+/)[0]
  const extraArgs = match?.[2]?.trim() ? match[2].trim().split(/\s+/) : []
  if (!existsSync(executable)) throw new Error(`卸载程序不存在：${executable}`)
  const result = spawnSync(executable, ['/S', ...extraArgs], {
    stdio: 'inherit',
    windowsHide: true,
    timeout: 300_000
  })
  if (result.status !== 0) throw new Error(`静默卸载失败，退出码 ${result.status}`)
}

function registryKeyExists(key) {
  const result = spawnSync('reg', ['query', key], { encoding: 'utf8', windowsHide: true })
  return result.status === 0
}

/** NSIS 卸载程序会复制自身到临时目录执行，原进程先退出；这里轮询等待真实清理完成。 */
async function waitFor(condition, { description, timeout = 60_000, interval = 500 }) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeout) {
    if (await condition()) return
    await new Promise((resolveWait) => setTimeout(resolveWait, interval))
  }
  throw new Error(`等待超时：${description}`)
}

function createRegistryKey(key, value) {
  const result = spawnSync('reg', ['add', key, '/ve', '/t', 'REG_SZ', '/d', value, '/f'], {
    encoding: 'utf8',
    windowsHide: true
  })
  if (result.status !== 0) throw new Error(`写入注册表项失败：${key}`)
}

async function launchInstalledApp({ executablePath, userDataDir, appDataDir, localAppDataDir }) {
  return electron.launch({
    executablePath,
    args: [`--user-data-dir=${userDataDir}`],
    env: cleanEnvironment({ APPDATA: appDataDir, LOCALAPPDATA: localAppDataDir }),
    timeout: 60_000
  })
}

async function createVault(app, { vaultPath, vaultName, password }) {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.getByRole('button', { name: '创建密码库' }).waitFor()

  await app.evaluate(({ dialog }, targetPath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: targetPath })
  }, vaultPath)

  await page.getByRole('button', { name: '创建密码库' }).click()
  await page.locator('#name').fill(vaultName)
  await page.locator('#password').fill(password)
  await page.locator('#confirmPassword').fill(password)
  await page.getByRole('button', { name: '选择位置并创建' }).click()
  await page.getByRole('heading', { name: vaultName }).waitFor()

  const vaultStat = await stat(vaultPath)
  if (vaultStat.size <= 0) throw new Error('密码库文件为空')
  return vaultStat.size
}

async function createBackup(page) {
  await page.evaluate(() => {
    globalThis.location.hash = '#/vault/backup'
  })
  const button = page.getByRole('button', { name: '立即备份', exact: true })
  await button.waitFor()
  await button.click()
  await page.getByText('已生成备份').waitFor()
}

async function unlockVault(app, { vaultPath, password, vaultName }) {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')

  const passwordInput = page.getByPlaceholder('输入主密码')
  try {
    // 默认「启动时打开上次密码库」，升级后应直接停在锁定页。
    await passwordInput.waitFor({ timeout: 15_000 })
  } catch {
    await page.getByRole('button', { name: '打开已有密码库' }).click()
    await app.evaluate(({ dialog }, targetPath) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [targetPath] })
    }, vaultPath)
    await page.getByRole('button', { name: '选择密码库文件' }).click()
    await page.getByText(`已选择：${vaultPath}`).waitFor()
    await passwordInput.waitFor()
  }

  await passwordInput.fill(password)
  await page.getByRole('button', { name: '解锁密码库' }).click()
  await page.getByRole('heading', { name: vaultName }).waitFor()
}

async function main() {
  const tempDir = await mkdtemp(join(tmpdir(), 'keynest-install-'))
  const installDir = join(tempDir, 'install')
  const vaultDir = join(tempDir, 'vaults')
  const vaultPath = join(vaultDir, 'smoke.vault')
  const userDataDir = join(tempDir, 'userData')
  const appDataDir = join(tempDir, 'appdata')
  const localAppDataDir = join(tempDir, 'localappdata')
  await mkdir(vaultDir, { recursive: true })

  const installerPath = findInstaller()
  const password = `Install-${randomUUID()}`
  const result = {
    installer: installerPath,
    installDir,
    vaultPath,
    version: null,
    vaultSizeBytes: 0,
    backupFiles: [],
    installed: false,
    extensionBundled: false,
    upgraded: false,
    uninstalled: false,
    vaultPreserved: false,
    settingsPreserved: false,
    backupPreserved: false,
    bridgeRegistryRemoved: false
  }

  let app
  try {
    // 1. 真实安装
    const executablePath = runInstaller(installerPath, installDir)
    result.installed = true

    // 扩展必须随安装包落到 asar 之外，Chrome 才能作为已解压扩展加载。
    const extensionManifest = join(installDir, 'resources', 'extension', 'manifest.json')
    if (!existsSync(extensionManifest)) {
      throw new Error(`安装后未找到扩展目录：${extensionManifest}`)
    }
    result.extensionBundled = true

    app = await launchInstalledApp({ executablePath, userDataDir, appDataDir, localAppDataDir })
    result.version = await app.evaluate(({ app: electronApp }) => electronApp.getVersion())
    result.vaultSizeBytes = await createVault(app, { vaultPath, vaultName: VAULT_NAME, password })
    await createBackup(await app.firstWindow())
    await app.close()
    app = undefined

    // 2. 覆盖升级（同一安装目录）
    runInstaller(installerPath, installDir)
    app = await launchInstalledApp({ executablePath, userDataDir, appDataDir, localAppDataDir })
    await unlockVault(app, { vaultPath, password, vaultName: VAULT_NAME })
    result.upgraded = true
    await app.close()
    app = undefined

    // 3. 模拟用户启用桥接，写入 Native Messaging 注册表项
    for (const key of BRIDGE_REGISTRY_KEYS) {
      createRegistryKey(key, join(installDir, `${BRIDGE_MANIFEST_NAME}.json`))
    }

    // 4. 卸载
    const entry = findUninstallEntry()
    runUninstaller(entry.uninstallString)
    result.uninstalled = true

    await waitFor(() => !existsSync(join(installDir, 'keynest.exe')), {
      description: '卸载程序移除程序文件'
    })
    await waitFor(() => BRIDGE_REGISTRY_KEYS.every((key) => !registryKeyExists(key)), {
      description: '卸载程序清理 Native Messaging 注册表项'
    })

    // 5. 断言用户数据保留、注册表清理
    const vaultStat = await stat(vaultPath)
    if (vaultStat.size <= 0) throw new Error('卸载后密码库文件丢失或为空')
    result.vaultPreserved = true

    const settingsPath = join(userDataDir, 'settings.json')
    if (!existsSync(settingsPath)) throw new Error('卸载后设置文件丢失')
    result.settingsPreserved = true

    const backupFiles = (await readdir(vaultDir)).filter((name) => name.includes('.backup-'))
    if (backupFiles.length === 0) throw new Error('卸载后备份文件丢失')
    result.backupFiles = backupFiles
    result.backupPreserved = true

    result.bridgeRegistryRemoved = true

    console.log(JSON.stringify(result, null, 2))
  } finally {
    if (app) await app.close()
    await rm(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
}

await main()
