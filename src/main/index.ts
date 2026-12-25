import { join } from 'node:path'
import {
  app,
  BrowserWindow,
  clipboard as electronClipboard,
  dialog,
  Menu,
  powerMonitor,
  shell
} from 'electron'
import { IPC_EVENTS } from '@shared/ipc-channels'
import { registerIpcHandlers } from './ipc'
import { isNativeHostMode } from './native-host/detect'
import { runNativeHost } from './native-host'
import { AutoBackupScheduler } from './services/auto-backup'
import { BrowserSaveBridge, type BrowserSaveRequest } from './services/browser-save-bridge'
import { createBrowserBridge } from './services/browser-bridge'
import { BridgeServer, resolveBridgeInfoPath } from './services/bridge-server'
import { ClipboardService } from './services/clipboard'
import { attachSessionErrorLogging, LoggerService, resolveLogPath } from './services/logger'
import {
  manifestFilePath,
  registerNativeManifest,
  writeNativeManifest
} from './services/native-manifest'
import { registerPowerLock } from './services/power-monitor'
import { SessionService } from './services/session'
import { resolveSettingsPath, SettingsService } from './services/settings'
import { applySecurityPolicy, configureApplicationMenu, validateRendererCspFile } from './security'
import { createMainWindow } from './window'

let session: SessionService | null = null
let clipboardService: ClipboardService | null = null
let settingsService: SettingsService | null = null
let autoBackupScheduler: AutoBackupScheduler | null = null
let bridgeServer: BridgeServer | null = null
let logger: LoggerService | null = null
let quitting = false

/**
 * 把保存请求转发给已打开的界面。没有可用窗口时返回 false，
 * 由 BrowserSaveBridge 映射为 E_APP_BUSY。
 */
function sendBrowserSaveRequest(request: BrowserSaveRequest): boolean {
  const windows = BrowserWindow.getAllWindows().filter((window) => !window.isDestroyed())
  if (windows.length === 0) return false
  for (const window of windows) {
    window.webContents.send(IPC_EVENTS.browserSaveRequest, request)
  }
  return true
}

if (isNativeHostMode()) {
  // Chrome/Edge 启动的 Native Messaging host：只做 stdio 与命名管道之间的帧转发。
  void runNativeHost({ primeStdout: true })
} else {
  // 仅开发构建支持 E2E 临时用户目录，打包产物忽略该变量。
  const e2eUserDataDir = app.isPackaged ? undefined : process.env['PW_E2E_USER_DATA_DIR']
  if (e2eUserDataDir) app.setPath('userData', e2eUserDataDir)
  const hasSingleInstanceLock = e2eUserDataDir ? true : app.requestSingleInstanceLock()

  if (!hasSingleInstanceLock) {
    app.quit()
  } else {
    app.on('second-instance', () => {
      const [window] = BrowserWindow.getAllWindows()
      if (!window) return
      if (window.isMinimized()) window.restore()
      window.focus()
    })

    app.whenReady().then(async () => {
      applySecurityPolicy(app)
      configureApplicationMenu(app.isPackaged, Menu)

      logger = new LoggerService({
        filePath: resolveLogPath({
          userDataDir: app.getPath('userData'),
          portableDir: process.env['PORTABLE_EXECUTABLE_DIR'] ?? null
        })
      })
      logger.info('app.started', { version: app.getVersion(), platform: process.platform })

      if (app.isPackaged) {
        const csp = await validateRendererCspFile(join(__dirname, '../renderer/index.html'))
        if (!csp.ok) {
          logger.error('security.csp.invalid', { code: csp.reason })
          await logger.flush()
          dialog.showErrorBox('启动失败', '页面安全策略校验未通过，应用无法启动。')
          app.quit()
          return
        }
      }

      session = new SessionService({ appVersion: app.getVersion() })
      session.bootstrap()
      attachSessionErrorLogging(session.events, logger)
      clipboardService = new ClipboardService({
        adapter: {
          readText: () => electronClipboard.readText(),
          writeText: (value) => electronClipboard.writeText(value)
        }
      })
      settingsService = new SettingsService({
        filePath: resolveSettingsPath({
          userDataDir: app.getPath('userData'),
          portableDir: process.env['PORTABLE_EXECUTABLE_DIR'] ?? null
        })
      })
      await settingsService.load()
      autoBackupScheduler = new AutoBackupScheduler({
        canRun: (vaultPath) => {
          const snapshot = session?.getSession()
          return (
            settingsService?.get().autoBackupEnabled === true &&
            snapshot?.status === 'unlocked' &&
            snapshot.filePath === vaultPath
          )
        }
      })
      const browserSave = new BrowserSaveBridge({ send: sendBrowserSaveRequest })
      registerIpcHandlers({
        session,
        clipboard: clipboardService,
        shell,
        settings: settingsService,
        autoBackup: autoBackupScheduler,
        browserSave
      })
      registerPowerLock(powerMonitor, session)

      const bridge = createBrowserBridge({
        session,
        hostVersion: app.getVersion(),
        save: (payload) => browserSave.delegate(payload)
      })
      bridgeServer = new BridgeServer({
        infoPath: resolveBridgeInfoPath(app.getPath('userData')),
        handle: (message) => bridge.handle(message)
      })
      try {
        await bridgeServer.start()
      } catch {
        // 桥接启动失败不影响桌面密码管理核心功能。
        bridgeServer = null
      }

      if (app.isPackaged) {
        try {
          // manifest 必须内嵌 host 的绝对路径，因此在每次启动时按当前安装位置生成。
          const manifestPath = manifestFilePath(join(app.getPath('userData'), 'bridge'))
          await writeNativeManifest({ manifestPath, hostPath: process.execPath })
          await registerNativeManifest(manifestPath)
        } catch {
          // 注册失败不影响桌面密码管理核心功能。
        }
      }

      createMainWindow()

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
      })
    })

    app.on('before-quit', (event) => {
      if (quitting) {
        autoBackupScheduler?.dispose()
        void bridgeServer?.stop()
        void session?.dispose()
        return
      }
      event.preventDefault()
      quitting = true
      void (async () => {
        try {
          await clipboardService?.dispose()
        } catch {
          // 退出清理失败不阻止退出。
        } finally {
          autoBackupScheduler?.dispose()
          await bridgeServer?.stop()
          await session?.dispose()
          await logger?.flush()
          app.quit()
        }
      })()
    })

    app.on('window-all-closed', () => {
      if (process.platform !== 'darwin') app.quit()
    })
  }
}
