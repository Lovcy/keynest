import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  exposeInMainWorld: vi.fn(),
  invoke: vi.fn(async () => ({ ok: true, data: null })),
  on: vi.fn(),
  removeListener: vi.fn()
}))

vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: mocks.exposeInMainWorld },
  ipcRenderer: {
    invoke: mocks.invoke,
    on: mocks.on,
    removeListener: mocks.removeListener
  }
}))

import { workbenchApi } from '../../../preload/index'

describe('preload 窄接口', () => {
  it('暴露唯一窄 API 且不暴露 ipcRenderer', () => {
    expect(Object.keys(workbenchApi).sort()).toEqual([
      'app',
      'backup',
      'browser',
      'clipboard',
      'dialog',
      'events',
      'extension',
      'password',
      'session',
      'settings',
      'shell',
      'vault'
    ])
    expect(workbenchApi).not.toHaveProperty('ipcRenderer')
    expect(workbenchApi).not.toHaveProperty('require')
    expect(workbenchApi).not.toHaveProperty('process')
  })

  it('IPC 调用使用固定通道并透传入参', async () => {
    await workbenchApi.vault.unlock({ password: 'secret' })
    expect(mocks.invoke).toHaveBeenCalledWith('vault:unlock', { password: 'secret' })

    await workbenchApi.shell.openUrl('https://example.test')
    expect(mocks.invoke).toHaveBeenCalledWith('shell:open-url', {
      url: 'https://example.test'
    })
  })

  it('导入导出与改密通道透传到固定 IPC 通道', async () => {
    await workbenchApi.dialog.pickImportFile()
    expect(mocks.invoke).toHaveBeenCalledWith('dialog:pick-import-file')

    await workbenchApi.dialog.pickExternalImportFile()
    expect(mocks.invoke).toHaveBeenCalledWith('dialog:pick-external-import-file')

    await workbenchApi.vault.parseExternalImport({ path: 'C:/vault/export.csv' })
    expect(mocks.invoke).toHaveBeenCalledWith('vault:parse-external-import', {
      path: 'C:/vault/export.csv'
    })

    await workbenchApi.dialog.pickExportPath({ defaultName: 'mine' })
    expect(mocks.invoke).toHaveBeenCalledWith('dialog:pick-export-path', { defaultName: 'mine' })

    await workbenchApi.vault.decryptImport({ path: 'C:/vault/backup.vault', password: 'secret' })
    expect(mocks.invoke).toHaveBeenCalledWith('vault:decrypt-import', {
      path: 'C:/vault/backup.vault',
      password: 'secret'
    })

    await workbenchApi.vault.createSafetyBackup()
    expect(mocks.invoke).toHaveBeenCalledWith('vault:create-safety-backup')

    await workbenchApi.vault.changePassword({
      oldPassword: 'old-password',
      newPassword: 'new-password'
    })
    expect(mocks.invoke).toHaveBeenCalledWith('vault:change-password', {
      oldPassword: 'old-password',
      newPassword: 'new-password'
    })

    const exportInput = {
      payload: { schemaVersion: 2 },
      targetPath: 'C:/vault/export.vault',
      exportPassword: 'export-password',
      passwordMode: 'custom' as const
    }
    await workbenchApi.vault.exportVault(exportInput as never)
    expect(mocks.invoke).toHaveBeenCalledWith('vault:export', exportInput)
  })

  it('密码生成通道透传选项到固定 IPC 通道', async () => {
    const options = {
      length: 20,
      lowercase: true,
      uppercase: true,
      digits: true,
      symbols: true,
      excludeAmbiguous: false
    }
    await workbenchApi.password.generate(options)
    expect(mocks.invoke).toHaveBeenCalledWith('password:generate', options)
  })

  it('备份通道透传到固定 IPC 通道', async () => {
    await workbenchApi.backup.list()
    expect(mocks.invoke).toHaveBeenCalledWith('backup:list')

    await workbenchApi.backup.create()
    expect(mocks.invoke).toHaveBeenCalledWith('backup:create')

    const input = { path: 'C:/vaults/.backup-20261224100000000.vault', password: 'secret' }
    await workbenchApi.backup.verify(input)
    expect(mocks.invoke).toHaveBeenCalledWith('backup:verify', input)

    await workbenchApi.backup.restore(input)
    expect(mocks.invoke).toHaveBeenCalledWith('backup:restore', input)
  })

  it('设置通道透传补丁与移除最近库入参', async () => {
    await workbenchApi.settings.get()
    expect(mocks.invoke).toHaveBeenCalledWith('settings:get')

    await workbenchApi.settings.update({ theme: 'light' })
    expect(mocks.invoke).toHaveBeenCalledWith('settings:update', { theme: 'light' })

    await workbenchApi.settings.forgetRecent({ path: 'C:/vaults/a.vault' })
    expect(mocks.invoke).toHaveBeenCalledWith('settings:forget-recent', {
      path: 'C:/vaults/a.vault'
    })
  })

  it('密码库清单通道透传到固定 IPC 通道', async () => {
    await workbenchApi.vault.libraryList()
    expect(mocks.invoke).toHaveBeenCalledWith('vault:library-list')

    await workbenchApi.vault.libraryAdd({ path: 'C:/vaults/a.vault', alias: '工作' })
    expect(mocks.invoke).toHaveBeenCalledWith('vault:library-add', {
      path: 'C:/vaults/a.vault',
      alias: '工作'
    })

    await workbenchApi.vault.libraryRemove({ path: 'C:/vaults/a.vault' })
    expect(mocks.invoke).toHaveBeenCalledWith('vault:library-remove', {
      path: 'C:/vaults/a.vault'
    })

    await workbenchApi.vault.libraryRename({ path: 'C:/vaults/a.vault', alias: '新名' })
    expect(mocks.invoke).toHaveBeenCalledWith('vault:library-rename', {
      path: 'C:/vaults/a.vault',
      alias: '新名'
    })
  })

  it('扩展通道透传到固定 IPC 通道', async () => {
    await workbenchApi.extension.getInfo()
    expect(mocks.invoke).toHaveBeenCalledWith('extension:get-info')

    await workbenchApi.extension.reveal()
    expect(mocks.invoke).toHaveBeenCalledWith('extension:reveal')
  })

  it('锁定事件可订阅并可取消订阅', () => {
    const listener = vi.fn()
    const unsubscribe = workbenchApi.events.onLocked(listener)

    expect(mocks.on).toHaveBeenCalledWith('vault:locked', expect.any(Function))
    const wrapped = mocks.on.mock.calls[0][1] as (event: unknown, payload: unknown) => void
    wrapped({}, { reason: 'idle' })
    expect(listener).toHaveBeenCalledWith({ reason: 'idle' })

    unsubscribe()
    expect(mocks.removeListener).toHaveBeenCalledWith('vault:locked', wrapped)
  })

  it('浏览器保存回执透传到固定 IPC 通道', async () => {
    const reply = {
      correlationId: 'corr-1',
      result: { outcome: 'created' as const, credentialId: 'c1' }
    }
    await workbenchApi.browser.saveReply(reply)
    expect(mocks.invoke).toHaveBeenCalledWith('browser:save-reply', reply)
  })

  it('浏览器保存请求事件可订阅并可取消订阅', () => {
    const listener = vi.fn()
    const unsubscribe = workbenchApi.events.onBrowserSaveRequest(listener)

    expect(mocks.on).toHaveBeenCalledWith('browser:save-request', expect.any(Function))
    const wrapped = mocks.on.mock.calls[0][1] as (event: unknown, payload: unknown) => void
    const request = {
      correlationId: 'corr-1',
      payload: {
        name: '站点',
        type: 'website',
        username: 'u',
        password: 'p',
        url: '',
        tagNames: []
      }
    }
    wrapped({}, request)
    expect(listener).toHaveBeenCalledWith(request)

    unsubscribe()
    expect(mocks.removeListener).toHaveBeenCalledWith('browser:save-request', wrapped)
  })
})
