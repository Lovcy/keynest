// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { useSessionStore } from '../../../renderer/src/stores/session-store'

afterEach(() => {
  useSessionStore.getState().resetToWelcome()
})

describe('session store vaultName', () => {
  it('setVaultName 仅更新当前密码库名称并保留其余会话状态', () => {
    useSessionStore.getState().applySnapshot({
      status: 'unlocked',
      filePath: 'C:/vaults/test.vault',
      vaultName: '当前密码库'
    })

    useSessionStore.getState().setVaultName('工作密码库')

    expect(useSessionStore.getState()).toMatchObject({
      status: 'unlocked',
      filePath: 'C:/vaults/test.vault',
      vaultName: '工作密码库'
    })
  })
})
