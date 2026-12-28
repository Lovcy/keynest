import type { IpcRendererEvent } from 'electron'
import { contextBridge, ipcRenderer } from 'electron'
import { IPC_CHANNELS, IPC_EVENTS } from '@shared/ipc-channels'
import type { WorkbenchApi } from '@shared/types/ipc'

function subscribe<TPayload>(channel: string, listener: (payload: TPayload) => void): () => void {
  const wrapped = (_event: IpcRendererEvent, payload: TPayload): void => listener(payload)
  ipcRenderer.on(channel, wrapped)
  return () => {
    ipcRenderer.removeListener(channel, wrapped)
  }
}

export const workbenchApi: WorkbenchApi = {
  app: {
    bootstrap: () => ipcRenderer.invoke(IPC_CHANNELS.appBootstrap)
  },
  dialog: {
    pickVault: () => ipcRenderer.invoke(IPC_CHANNELS.dialogPickVault),
    pickNewVaultPath: (input) => ipcRenderer.invoke(IPC_CHANNELS.dialogPickNewVaultPath, input),
    pickImportFile: () => ipcRenderer.invoke(IPC_CHANNELS.dialogPickImportFile),
    pickExternalImportFile: () => ipcRenderer.invoke(IPC_CHANNELS.dialogPickExternalImportFile),
    pickExportPath: (input) => ipcRenderer.invoke(IPC_CHANNELS.dialogPickExportPath, input)
  },
  vault: {
    create: (input) => ipcRenderer.invoke(IPC_CHANNELS.vaultCreate, input),
    open: (input) => ipcRenderer.invoke(IPC_CHANNELS.vaultOpen, input),
    unlock: (input) => ipcRenderer.invoke(IPC_CHANNELS.vaultUnlock, input),
    getSession: () => ipcRenderer.invoke(IPC_CHANNELS.vaultGetSession),
    save: (input) => ipcRenderer.invoke(IPC_CHANNELS.vaultSave, input),
    lock: (input) => ipcRenderer.invoke(IPC_CHANNELS.vaultLock, input ?? {}),
    changePassword: (input) => ipcRenderer.invoke(IPC_CHANNELS.vaultChangePassword, input),
    exportVault: (input) => ipcRenderer.invoke(IPC_CHANNELS.vaultExport, input),
    decryptImport: (input) => ipcRenderer.invoke(IPC_CHANNELS.vaultDecryptImport, input),
    parseExternalImport: (input) =>
      ipcRenderer.invoke(IPC_CHANNELS.vaultParseExternalImport, input),
    exportImportTemplate: () => ipcRenderer.invoke(IPC_CHANNELS.vaultExportImportTemplate),
    createSafetyBackup: () => ipcRenderer.invoke(IPC_CHANNELS.vaultCreateSafetyBackup),
    close: () => ipcRenderer.invoke(IPC_CHANNELS.vaultClose),
    libraryList: () => ipcRenderer.invoke(IPC_CHANNELS.vaultLibraryList),
    libraryAdd: (input) => ipcRenderer.invoke(IPC_CHANNELS.vaultLibraryAdd, input),
    libraryRemove: (input) => ipcRenderer.invoke(IPC_CHANNELS.vaultLibraryRemove, input),
    libraryRename: (input) => ipcRenderer.invoke(IPC_CHANNELS.vaultLibraryRename, input),
    revealPath: (input) => ipcRenderer.invoke(IPC_CHANNELS.vaultRevealPath, input)
  },
  clipboard: {
    copy: (input) => ipcRenderer.invoke(IPC_CHANNELS.clipboardCopy, input),
    clear: () => ipcRenderer.invoke(IPC_CHANNELS.clipboardClear)
  },
  password: {
    generate: (options) => ipcRenderer.invoke(IPC_CHANNELS.passwordGenerate, options)
  },
  backup: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.backupList),
    create: () => ipcRenderer.invoke(IPC_CHANNELS.backupCreate),
    verify: (input) => ipcRenderer.invoke(IPC_CHANNELS.backupVerify, input),
    restore: (input) => ipcRenderer.invoke(IPC_CHANNELS.backupRestore, input)
  },
  shell: {
    openUrl: (url) => ipcRenderer.invoke(IPC_CHANNELS.shellOpenUrl, { url })
  },
  settings: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.settingsGet),
    update: (patch) => ipcRenderer.invoke(IPC_CHANNELS.settingsUpdate, patch),
    forgetRecent: (input) => ipcRenderer.invoke(IPC_CHANNELS.settingsForgetRecent, input)
  },
  session: {
    touch: () => ipcRenderer.invoke(IPC_CHANNELS.sessionTouch)
  },
  extension: {
    getInfo: () => ipcRenderer.invoke(IPC_CHANNELS.extensionGetInfo),
    reveal: () => ipcRenderer.invoke(IPC_CHANNELS.extensionReveal)
  },
  browser: {
    saveReply: (reply) => ipcRenderer.invoke(IPC_CHANNELS.browserSaveReply, reply)
  },
  events: {
    onLocked: (listener) => subscribe(IPC_EVENTS.vaultLocked, listener),
    onLockPending: (listener) => subscribe(IPC_EVENTS.vaultLockPending, listener),
    onSaveError: (listener) => subscribe(IPC_EVENTS.vaultSaveError, listener),
    onClipboardCleared: (listener) => subscribe(IPC_EVENTS.clipboardCleared, listener),
    onBrowserSaveRequest: (listener) => subscribe(IPC_EVENTS.browserSaveRequest, listener)
  }
}

contextBridge.exposeInMainWorld('workbench', workbenchApi)
