import { join } from 'node:path'
import { app, BrowserWindow } from 'electron'
import { buildWebPreferences, resolveWindowIconPath } from './window-options'

export function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 720,
    show: false,
    autoHideMenuBar: true,
    icon: resolveWindowIconPath(__dirname),
    webPreferences: buildWebPreferences(join(__dirname, '../preload/index.js'), app.isPackaged)
  })

  window.once('ready-to-show', () => window.show())

  const rendererUrl = process.env['ELECTRON_RENDERER_URL']
  if (rendererUrl) {
    void window.loadURL(rendererUrl)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return window
}
