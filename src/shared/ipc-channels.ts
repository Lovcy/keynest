export const IPC_CHANNELS = {
  appBootstrap: 'app:bootstrap',
  dialogPickVault: 'dialog:pick-vault',
  dialogPickNewVaultPath: 'dialog:pick-new-vault-path',
  dialogPickImportFile: 'dialog:pick-import-file',
  dialogPickExternalImportFile: 'dialog:pick-external-import-file',
  dialogPickExportPath: 'dialog:pick-export-path',
  vaultCreate: 'vault:create',
  vaultOpen: 'vault:open',
  vaultUnlock: 'vault:unlock',
  vaultGetSession: 'vault:get-session',
  vaultSave: 'vault:save',
  vaultLock: 'vault:lock',
  vaultChangePassword: 'vault:change-password',
  vaultExport: 'vault:export',
  vaultDecryptImport: 'vault:decrypt-import',
  vaultParseExternalImport: 'vault:parse-external-import',
  vaultExportImportTemplate: 'vault:export-import-template',
  vaultCreateSafetyBackup: 'vault:create-safety-backup',
  vaultClose: 'vault:close',
  vaultLibraryList: 'vault:library-list',
  vaultLibraryAdd: 'vault:library-add',
  vaultLibraryRemove: 'vault:library-remove',
  vaultLibraryRename: 'vault:library-rename',
  vaultRevealPath: 'vault:reveal-path',
  clipboardCopy: 'clipboard:copy',
  clipboardClear: 'clipboard:clear',
  passwordGenerate: 'password:generate',
  backupList: 'backup:list',
  backupCreate: 'backup:create',
  backupVerify: 'backup:verify',
  backupRestore: 'backup:restore',
  shellOpenUrl: 'shell:open-url',
  settingsGet: 'settings:get',
  settingsUpdate: 'settings:update',
  settingsForgetRecent: 'settings:forget-recent',
  sessionTouch: 'session:touch',
  extensionGetInfo: 'extension:get-info',
  extensionReveal: 'extension:reveal',
  browserSaveReply: 'browser:save-reply'
} as const

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]

export const IPC_EVENTS = {
  vaultLocked: 'vault:locked',
  vaultLockPending: 'vault:lock-pending',
  vaultSaveError: 'vault:save-error',
  clipboardCleared: 'clipboard:cleared',
  browserSaveRequest: 'browser:save-request'
} as const

export type IpcEvent = (typeof IPC_EVENTS)[keyof typeof IPC_EVENTS]
