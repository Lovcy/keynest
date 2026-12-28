import { describe, expect, it } from 'vitest'
import { IPC_CHANNELS, IPC_EVENTS } from '@shared/ipc-channels'

describe('IPC 契约', () => {
  it('invoke 通道唯一', () => {
    const channels = Object.values(IPC_CHANNELS)
    expect(new Set(channels).size).toBe(channels.length)
  })

  it('event 通道唯一', () => {
    const events = Object.values(IPC_EVENTS)
    expect(new Set(events).size).toBe(events.length)
  })

  it('invoke 与 event 通道不重名', () => {
    const channels = new Set<string>(Object.values(IPC_CHANNELS))
    for (const event of Object.values(IPC_EVENTS)) {
      expect(channels.has(event)).toBe(false)
    }
  })

  it('通道名遵循 domain:action 且全小写', () => {
    for (const channel of [...Object.values(IPC_CHANNELS), ...Object.values(IPC_EVENTS)]) {
      expect(channel).toMatch(/^[a-z][a-z-]*:[a-z][a-z-]*$/)
    }
  })

  it('包含密码生成通道', () => {
    expect(IPC_CHANNELS.passwordGenerate).toBe('password:generate')
  })

  it('包含导出 CSV 导入模板通道', () => {
    expect(IPC_CHANNELS.vaultExportImportTemplate).toBe('vault:export-import-template')
  })

  it('包含备份中心四个通道', () => {
    expect(IPC_CHANNELS.backupList).toBe('backup:list')
    expect(IPC_CHANNELS.backupCreate).toBe('backup:create')
    expect(IPC_CHANNELS.backupVerify).toBe('backup:verify')
    expect(IPC_CHANNELS.backupRestore).toBe('backup:restore')
  })

  it('包含扩展分发通道', () => {
    expect(IPC_CHANNELS.extensionGetInfo).toBe('extension:get-info')
    expect(IPC_CHANNELS.extensionReveal).toBe('extension:reveal')
  })

  it('包含浏览器保存回执通道与事件', () => {
    expect(IPC_CHANNELS.browserSaveReply).toBe('browser:save-reply')
    expect(IPC_EVENTS.browserSaveRequest).toBe('browser:save-request')
  })

  it('包含密码库清单四个通道', () => {
    expect(IPC_CHANNELS.vaultLibraryList).toBe('vault:library-list')
    expect(IPC_CHANNELS.vaultLibraryAdd).toBe('vault:library-add')
    expect(IPC_CHANNELS.vaultLibraryRemove).toBe('vault:library-remove')
    expect(IPC_CHANNELS.vaultLibraryRename).toBe('vault:library-rename')
    expect(IPC_CHANNELS.vaultRevealPath).toBe('vault:reveal-path')
  })
})
