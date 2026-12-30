import { join } from 'node:path'
import {
  app,
  BrowserWindow,
  clipboard as electronClipboard,
  dialog,
  Menu,
  nativeTheme,
  powerMonitor,
  shell,
  Tray
} from 'electron'
import { IPC_EVENTS } from '@shared/ipc-channels'
import { registerIpcHandlers } from './ipc'
import { isNativeHostMode } from './native-host/detect'
import { runNativeHost } from './native-host'
import {
  isQuitRequestSignal,
  QUIT_REQUEST_NO_INSTANCE_EXIT_CODE,
  QUIT_REQUEST_SIGNAL,
  resolveLaunchMode
} from './launch-mode'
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
import { SESSION_EVENTS, SessionService } from './services/session'
import { resolveSettingsPath, SettingsService } from './services/settings'
import { applySecurityPolicy, configureApplicationMenu, validateRendererCspFile } from './security'
import { applyNativeTheme, prepareStartupTheme, resolveWindowBackgroundColor } from './theme'
import { resolveCloseAction, TrayService, type TrayConstructor } from './tray'
import { createMainWindow } from './window'
import { resolveWindowIconPath } from './window-options'

let session: SessionService | null = null
let clipboardService: ClipboardService | null = null
let settingsService: SettingsService | null = null
let autoBackupScheduler: AutoBackupScheduler | null = null
let bridgeServer: BridgeServer | null = null
let logger: LoggerService | null = null
let tray: TrayService | null = null
let mainWindow: BrowserWindow | null = null
let windowBackgroundColor: string | undefined
let quitting = false
/**
 * 退出清理链的兜底时限。剪贴板清理、桥接关闭或会话释放卡住时，
 * 超时直接结束进程，避免托盘图标已消失、进程却仍在运行。
 */
const QUIT_TIMEOUT_MS = 5_000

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

/**
 * 取得主窗口单例；不存在或已销毁时创建。
 * 关闭拦截只在创建时注册一次，避免隐藏窗口被重复挂监听。
 */
function ensureMainWindow(): BrowserWindow {
  if (mainWindow && !mainWindow.isDestroyed()) return mainWindow

  const window = createMainWindow({ backgroundColor: windowBackgroundColor })
  window.on('close', (event) => {
    // 设置尚未加载时不拦截，保持原有「关闭即退出」语义。
    if (!settingsService) return
    const action = resolveCloseAction({
      quitting,
      closeToTray: settingsService.get().closeToTray
    })
    if (action === 'destroy') return
    event.preventDefault()
    window.hide()
  })
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null
  })
  mainWindow = window
  return window
}

/** 显示并聚焦主窗口；隐藏与最小化两种状态都能恢复。 */
function showMainWindow(): void {
  const window = ensureMainWindow()
  if (window.isMinimized()) window.restore()
  if (!window.isVisible()) window.show()
  window.focus()
}

/** 托盘不可用时是空操作；也用于 IPC 之后的会话状态刷新。 */
function refreshTray(): void {
  tray?.refresh()
}

/** 创建托盘；失败时降级为无托盘，不影响应用启动。 */
function startTray(): void {
  try {
    tray = new TrayService({
      iconPath: resolveWindowIconPath(__dirname),
      Tray: Tray as unknown as TrayConstructor,
      Menu: {
        buildFromTemplate: (items) =>
          Menu.buildFromTemplate(items.map((item) => ({ label: item.label, click: item.click })))
      },
      getSessionStatus: () => session?.getSession().status ?? 'boot',
      onOpenWindow: showMainWindow,
      onLock: () => void session?.lock('tray'),
      onQuit: () => app.quit()
    })
    tray.start()
    logger?.info('tray.started')
  } catch {
    // 托盘不可用不影响桌面密码管理核心功能；只记录事件名，不记录路径或状态细节。
    logger?.error('tray.failed', {})
    tray = null
  }
}

const launchMode = resolveLaunchMode({
  argv: process.argv,
  isNativeHost: isNativeHostMode()
})

if (launchMode === 'native-host') {
  // Chrome/Edge 启动的 Native Messaging host：只做 stdio 与命名管道之间的帧转发。
  void runNativeHost({ primeStdout: true })
} else if (launchMode === 'quit-request') {
  // 安装器请求退出：把信号交给已运行的实例。没有已运行实例时
  // requestSingleInstanceLock 返回 true，用单独的退出码告诉安装器不必等待。
  const lockAcquired = app.requestSingleInstanceLock(QUIT_REQUEST_SIGNAL)
  app.exit(lockAcquired ? QUIT_REQUEST_NO_INSTANCE_EXIT_CODE : 0)
} else {
  // 仅开发构建支持 E2E 临时用户目录，打包产物忽略该变量。
  const e2eUserDataDir = app.isPackaged ? undefined : process.env['PW_E2E_USER_DATA_DIR']
  if (e2eUserDataDir) app.setPath('userData', e2eUserDataDir)
  const hasSingleInstanceLock = e2eUserDataDir ? true : app.requestSingleInstanceLock()

  if (!hasSingleInstanceLock) {
    app.quit()
  } else {
    // 窗口可能处于隐藏或最小化状态，统一走恢复逻辑；
    // 安装器的退出请求则交给正常的退出清理链。
    app.on('second-instance', (_event, _commandLine, _workingDirectory, additionalData) => {
      if (isQuitRequestSignal(additionalData)) {
        logger?.info('app.quit.requested', {})
        app.quit()
        return
      }
      showMainWindow()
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
      // 原生主题必须先于窗口创建：首帧即为已保存主题，避免白闪。
      const startup = prepareStartupTheme(nativeTheme, settingsService.get().theme)
      windowBackgroundColor = startup.backgroundColor
      // 偏好为 system 时，操作系统主题变化也要同步窗口背景；显式主题由 IPC 回调处理。
      nativeTheme.on('updated', () => {
        if (settingsService?.get().theme !== 'system') return
        if (!mainWindow || mainWindow.isDestroyed()) return
        const resolved = nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
        mainWindow.setBackgroundColor(resolveWindowBackgroundColor(resolved))
      })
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
        browserSave,
        onSessionChange: refreshTray,
        onThemeApplied: (theme) => {
          const resolved = applyNativeTheme(nativeTheme, theme)
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.setBackgroundColor(resolveWindowBackgroundColor(resolved))
          }
        }
      })
      registerPowerLock(powerMonitor, session)
      // 自动锁定、休眠与锁屏都不经 IPC，必须单独订阅才能刷新托盘菜单。
      session.events.on(SESSION_EVENTS.locked, () => tray?.refresh())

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

      ensureMainWindow()
      startTray()

      app.on('activate', () => showMainWindow())
    })

    app.on('before-quit', (event) => {
      if (quitting) {
        tray?.dispose()
        autoBackupScheduler?.dispose()
        void bridgeServer?.stop()
        void session?.dispose()
        return
      }
      event.preventDefault()
      quitting = true
      logger?.info('app.quit.started', {})
      // 兜底：清理链卡住时直接结束进程。托盘图标在 finally 里已经销毁，
      // 残留的进程既没有窗口也没有图标，安装器却会按进程名把它拦下来。
      const watchdog = setTimeout(() => {
        logger?.error('app.quit.timeout', {})
        void logger?.flush()
        app.exit(0)
      }, QUIT_TIMEOUT_MS)
      void (async () => {
        try {
          await clipboardService?.dispose()
        } catch {
          // 退出清理失败不阻止退出。
        } finally {
          tray?.dispose()
          autoBackupScheduler?.dispose()
          await bridgeServer?.stop()
          await session?.dispose()
          logger?.info('app.quit.finished', {})
          await logger?.flush()
          clearTimeout(watchdog)
          app.quit()
        }
      })()
    })

    app.on('window-all-closed', () => {
      if (process.platform !== 'darwin') app.quit()
    })
  }
}
