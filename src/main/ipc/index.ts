import type { IpcMainInvokeEvent } from 'electron'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { existsSync } from 'node:fs'
import { extname, basename, dirname, join } from 'node:path'
import { EXTERNAL_IMPORT_EXTENSION } from '@shared/constants'
import { ERROR_MESSAGES } from '@shared/error-codes'
import type { ErrorCode } from '@shared/error-codes'
import { IPC_CHANNELS, IPC_EVENTS } from '@shared/ipc-channels'
import type { IpcChannel } from '@shared/ipc-channels'
import { browserSaveReplySchema } from '@shared/schemas/bridge'
import { pickNewVaultPathInputSchema } from '@shared/schemas/vault'
import type { Result } from '@shared/types/common'
import type { AppBootstrap, ExtensionInfo, PathSelection } from '@shared/types/ipc'
import type { ThemeMode } from '@shared/types/settings'
import { createActionHandlers, type ShellOpener } from './actions'
import { createBackupHandlers } from './backup-handlers'
import { createVaultHandlers, parseInput } from './handlers'
import { createLibraryHandlers } from './library-handlers'
import { createSettingsHandlers } from './settings-handlers'
import { createTransferHandlers } from './transfer-handlers'
import type { ClipboardService } from '../services/clipboard'
import type { BrowserSaveBridge } from '../services/browser-save-bridge'
import type { AutoBackupScheduler } from '../services/auto-backup'
import { VaultError } from '../services/errors'
import {
  buildExtensionInfo,
  extensionManifestPath,
  resolveExtensionDir
} from '../services/extension-distribution'
import { readNativeManifestRegistration } from '../services/native-manifest'
import { grantVaultPath, isVaultFilePath, suggestVaultPath } from '../services/paths'
import { SESSION_EVENTS } from '../services/session'
import type { SessionService } from '../services/session'
import type { SettingsService } from '../services/settings'

export type IpcHandler<TInput, TOutput> = (
  input: TInput,
  event: IpcMainInvokeEvent
) => TOutput | Promise<TOutput>

const registeredChannels = new Set<IpcChannel>()

function fail(code: ErrorCode): Result<never> {
  return { ok: false, error: { code, message: ERROR_MESSAGES[code] } }
}

function broadcast(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, payload)
  }
}

/**
 * 统一 IPC 注册入口：VaultError 映射为设计错误码，其余异常统一转为 E_INTERNAL。
 * 入参的 zod 权威校验由各业务 handler 完成（§9.5）。
 */
export function handle<TInput, TOutput>(
  channel: IpcChannel,
  handler: IpcHandler<TInput, TOutput>
): void {
  if (registeredChannels.has(channel)) {
    throw new Error(`IPC channel already registered: ${channel}`)
  }

  ipcMain.handle(channel, async (event, input: unknown): Promise<Result<TOutput>> => {
    try {
      const data = await handler(input as TInput, event)
      return { ok: true, data }
    } catch (error) {
      if (error instanceof VaultError) return fail(error.code)
      return fail('E_INTERNAL')
    }
  })

  registeredChannels.add(channel)
}

/**
 * 在 handler 成功后通知调用方（托盘据此刷新菜单）。
 * 抛错时不通知：异常路径不会改变会话状态。
 */
function notifyAfter<TInput, TOutput>(
  handler: IpcHandler<TInput, TOutput>,
  notify: (() => void) | undefined
): IpcHandler<TInput, TOutput> {
  if (!notify) return handler
  return async (input, event) => {
    const result = await handler(input, event)
    notify()
    return result
  }
}

export function registerIpcHandlers(deps: {
  session: SessionService
  clipboard: ClipboardService
  shell: ShellOpener
  settings: SettingsService
  autoBackup?: AutoBackupScheduler
  /** 浏览器保存委派；未注入时界面回执被丢弃。 */
  browserSave?: BrowserSaveBridge
  /** 会话状态可能已变化；托盘据此刷新菜单。 */
  onSessionChange?: () => void
  /** 主题写入成功后同步原生窗口与菜单。 */
  onThemeApplied?: (theme: ThemeMode) => void
}): void {
  const autoBackup = deps.autoBackup
  const notifySessionChange = deps.onSessionChange
  const handlers = createVaultHandlers(deps.session, {
    isRecentPath: (path) => deps.settings.isRecentVaultPath(path),
    recordRecentVault: (path) => deps.settings.recordRecentVault(path),
    onSaved: (vaultPath) => autoBackup?.schedule(vaultPath)
  })
  const actions = createActionHandlers({
    session: deps.session,
    clipboard: deps.clipboard,
    shell: deps.shell
  })
  const settingsHandlers = createSettingsHandlers(deps.settings, {
    onThemeApplied: deps.onThemeApplied
  })
  const libraryHandlers = createLibraryHandlers(deps.settings, {
    isRecentPath: (path) => deps.settings.isRecentVaultPath(path),
    reveal: (path) => shell.showItemInFolder(path)
  })
  const transferHandlers = createTransferHandlers({
    session: deps.session,
    appVersion: app.getVersion(),
    isKnownVaultPath: (path) => deps.settings.isKnownVaultPath(path),
    pickImportTemplatePath: async () => {
      const result = await dialog.showSaveDialog({
        title: '导出 CSV 导入模板',
        defaultPath: suggestVaultPath('钥匣导入模板').replace(/\.vault$/i, '.csv'),
        filters: [{ name: 'CSV', extensions: ['csv'] }]
      })
      if (result.canceled || !result.filePath) return null
      return result.filePath
    }
  })
  const backupHandlers = createBackupHandlers({
    session: deps.session,
    settings: deps.settings,
    autoBackup
  })
  const currentExtensionDir = (): string =>
    resolveExtensionDir({
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      appPath: app.getAppPath()
    })

  deps.clipboard.setClearedListener((event) => {
    broadcast(IPC_EVENTS.clipboardCleared, event)
  })

  deps.session.events.on(SESSION_EVENTS.locked, async ({ reason }) => {
    autoBackup?.cancel()
    deps.browserSave?.failAll('E_LOCKED')
    try {
      await deps.clipboard.clearIfOwned()
    } finally {
      broadcast(IPC_EVENTS.vaultLocked, { reason })
      for (const window of BrowserWindow.getAllWindows()) {
        if (!window.isDestroyed()) window.webContents.reload()
      }
    }
  })
  deps.session.events.on(SESSION_EVENTS.lockPending, ({ deadline }) => {
    broadcast(IPC_EVENTS.vaultLockPending, { deadline })
  })
  deps.session.events.on(SESSION_EVENTS.saveError, ({ code }) => {
    broadcast(IPC_EVENTS.vaultSaveError, { code })
  })

  handle<unknown, AppBootstrap>(IPC_CHANNELS.appBootstrap, () => {
    const settings = deps.settings.get()
    return {
      settings,
      recentVaults: settings.recentVaults,
      version: app.getVersion(),
      platform: process.platform
    }
  })

  handle<unknown, PathSelection | null>(IPC_CHANNELS.dialogPickVault, async () => {
    const result = await dialog.showOpenDialog({
      title: '打开密码库',
      properties: ['openFile'],
      filters: [{ name: '密码库', extensions: ['vault'] }]
    })
    if (result.canceled || result.filePaths.length === 0) return null

    const path = result.filePaths[0]
    if (!isVaultFilePath(path)) throw new VaultError('E_INVALID_INPUT')
    grantVaultPath(path)
    return { path }
  })

  handle<unknown, PathSelection | null>(IPC_CHANNELS.dialogPickNewVaultPath, async (input) => {
    const parsed = parseInput(pickNewVaultPathInputSchema, input)
    const result = await dialog.showSaveDialog({
      title: '创建密码库',
      defaultPath: suggestVaultPath(parsed.defaultName),
      filters: [{ name: '密码库', extensions: ['vault'] }]
    })
    if (result.canceled || !result.filePath) return null

    const path = isVaultFilePath(result.filePath) ? result.filePath : `${result.filePath}.vault`
    grantVaultPath(path)
    return { path }
  })

  handle<unknown, PathSelection | null>(IPC_CHANNELS.dialogPickImportFile, async () => {
    const result = await dialog.showOpenDialog({
      title: '选择导入文件',
      properties: ['openFile'],
      filters: [{ name: '密码库', extensions: ['vault'] }]
    })
    if (result.canceled || result.filePaths.length === 0) return null

    const path = result.filePaths[0]
    if (!isVaultFilePath(path)) throw new VaultError('E_INVALID_INPUT')
    grantVaultPath(path)
    return { path }
  })

  handle<unknown, PathSelection | null>(IPC_CHANNELS.dialogPickExternalImportFile, async () => {
    const result = await dialog.showOpenDialog({
      title: '选择第三方导入文件',
      properties: ['openFile'],
      // 允许选择任意文件，由服务层给出「请先导出为 CSV」的明确提示，
      // 而不是让原生格式用户在文件选择器里找不到自己的文件。
      filters: [
        { name: 'CSV', extensions: ['csv'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    })
    if (result.canceled || result.filePaths.length === 0) return null

    const path = result.filePaths[0]
    if (extname(path).toLowerCase() !== EXTERNAL_IMPORT_EXTENSION) {
      throw new VaultError('E_IMPORT_UNSUPPORTED_FORMAT')
    }
    grantVaultPath(path)
    return { path }
  })

  // 记住上一次导出所选目录，作为下次保存对话框的默认位置。
  // 目录只在主进程内保存，渲染进程不参与构造路径。
  let lastExportDir: string | null = null

  handle<unknown, PathSelection | null>(IPC_CHANNELS.dialogPickExportPath, async (input) => {
    const parsed = parseInput(pickNewVaultPathInputSchema, input)
    const suggested = suggestVaultPath(`${parsed.defaultName}-backup-${exportDateStamp()}`)
    const result = await dialog.showSaveDialog({
      title: '导出密码库',
      defaultPath: lastExportDir ? join(lastExportDir, basename(suggested)) : suggested,
      filters: [{ name: '密码库', extensions: ['vault'] }]
    })
    if (result.canceled || !result.filePath) return null

    lastExportDir = dirname(result.filePath)
    const path = isVaultFilePath(result.filePath) ? result.filePath : `${result.filePath}.vault`
    grantVaultPath(path)
    return { path }
  })

  handle(
    IPC_CHANNELS.vaultCreate,
    notifyAfter((input) => handlers.create(input), notifySessionChange)
  )
  handle(
    IPC_CHANNELS.vaultOpen,
    notifyAfter((input) => handlers.open(input), notifySessionChange)
  )
  handle(
    IPC_CHANNELS.vaultUnlock,
    notifyAfter((input) => handlers.unlock(input), notifySessionChange)
  )
  handle(IPC_CHANNELS.vaultGetSession, () => handlers.getSession())
  handle(IPC_CHANNELS.vaultSave, (input) => handlers.save(input))
  handle(
    IPC_CHANNELS.vaultLock,
    notifyAfter((input) => handlers.lock(input), notifySessionChange)
  )
  handle(
    IPC_CHANNELS.vaultClose,
    notifyAfter(async () => {
      await handlers.close()
      await deps.clipboard.clearIfOwned()
    }, notifySessionChange)
  )
  handle(IPC_CHANNELS.vaultLibraryList, () => libraryHandlers.list())
  handle(IPC_CHANNELS.vaultLibraryAdd, (input) => libraryHandlers.add(input))
  handle(IPC_CHANNELS.vaultLibraryRemove, (input) => libraryHandlers.remove(input))
  handle(IPC_CHANNELS.vaultLibraryRename, (input) => libraryHandlers.rename(input))
  handle(IPC_CHANNELS.vaultRevealPath, (input) => libraryHandlers.revealPath(input))
  handle(IPC_CHANNELS.sessionTouch, () => handlers.touch())
  handle<unknown, ExtensionInfo>(IPC_CHANNELS.extensionGetInfo, async () => {
    const extensionDir = currentExtensionDir()
    const manifestExists = existsSync(extensionManifestPath(extensionDir))
    const hostRegistered = await readNativeManifestRegistration()
    return buildExtensionInfo({ extensionDir, manifestExists, hostRegistered })
  })
  handle<unknown, void>(IPC_CHANNELS.extensionReveal, () => {
    // 不接受渲染进程传入的路径，只定位随应用分发的扩展目录。
    const manifestPath = extensionManifestPath(currentExtensionDir())
    if (!existsSync(manifestPath)) throw new VaultError('E_INVALID_INPUT')
    shell.showItemInFolder(manifestPath)
  })
  handle(IPC_CHANNELS.clipboardCopy, (input) => actions.copy(input))
  handle(IPC_CHANNELS.clipboardClear, () => actions.clear())
  handle(IPC_CHANNELS.passwordGenerate, (input) => actions.generate(input))
  handle(IPC_CHANNELS.shellOpenUrl, (input) => actions.openUrl(input))
  handle(IPC_CHANNELS.settingsGet, () => settingsHandlers.get())
  handle(IPC_CHANNELS.settingsUpdate, (input) => settingsHandlers.update(input))
  handle(IPC_CHANNELS.settingsForgetRecent, (input) => settingsHandlers.forgetRecent(input))
  handle(IPC_CHANNELS.vaultExport, (input) => transferHandlers.exportVault(input))
  handle(IPC_CHANNELS.vaultDecryptImport, (input) => transferHandlers.decryptImport(input))
  handle(IPC_CHANNELS.vaultParseExternalImport, (input) =>
    transferHandlers.parseExternalImport(input)
  )
  handle(IPC_CHANNELS.vaultExportImportTemplate, () => transferHandlers.exportImportTemplate())
  handle(IPC_CHANNELS.vaultCreateSafetyBackup, () => transferHandlers.createSafetyBackup())
  handle(IPC_CHANNELS.vaultChangePassword, (input) => transferHandlers.changePassword(input))
  handle(IPC_CHANNELS.backupList, () => backupHandlers.list())
  handle(IPC_CHANNELS.backupCreate, () => backupHandlers.create())
  handle(IPC_CHANNELS.backupVerify, (input) => backupHandlers.verify(input))
  handle(IPC_CHANNELS.backupRestore, (input) => backupHandlers.restore(input))
  handle<unknown, void>(IPC_CHANNELS.browserSaveReply, (input) => {
    const parsed = browserSaveReplySchema.safeParse(input)
    if (!parsed.success) throw new VaultError('E_INVALID_INPUT')
    deps.browserSave?.reply(parsed.data)
  })
}

function exportDateStamp(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}${month}${day}`
}

export function getRegisteredChannels(): readonly IpcChannel[] {
  return [...registeredChannels]
}
