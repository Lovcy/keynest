import { useCallback } from 'react'
import { App } from 'antd'
import type { CopyField } from '@shared/credential-actions'
import type { CopyKind } from '@shared/types/ipc'
import { ACTION_MESSAGES, getCopySuccessMessage } from '../lib/action-feedback'
import { useVaultStore } from '../stores/vault-store'

async function copyToClipboard(value: string, kind: CopyKind): Promise<boolean> {
  if (typeof window === 'undefined' || !window.workbench) return false
  const result = await window.workbench.clipboard.copy({ value, kind })
  return result.ok
}

async function openWebsite(url: string): Promise<boolean> {
  if (typeof window === 'undefined' || !window.workbench) return false
  const result = await window.workbench.shell.openUrl(url)
  return result.ok
}

export interface CredentialActions {
  copyField(credentialId: string, field: CopyField): Promise<boolean>
  openUrl(credentialId: string, url: string): Promise<boolean>
  quickLogin(credentialId: string, url: string, username: string): Promise<boolean>
}

export function useCredentialActions(): CredentialActions {
  const { message } = App.useApp()

  const announceCopy = useCallback(
    (label: string): void => {
      const clearSeconds =
        useVaultStore.getState().payload?.vault.settings.clipboardClearSeconds ?? 0
      message.success(getCopySuccessMessage(label, clearSeconds))
    },
    [message]
  )

  const copyField = useCallback(
    async (credentialId: string, field: CopyField): Promise<boolean> => {
      const copied = await copyToClipboard(field.value, field.kind)
      if (!copied) {
        message.error(ACTION_MESSAGES.copyFailed)
        return false
      }
      announceCopy(field.label)
      useVaultStore.getState().markCredentialUsed(credentialId)
      return true
    },
    [announceCopy, message]
  )

  const openUrl = useCallback(
    async (credentialId: string, url: string): Promise<boolean> => {
      if (!(await openWebsite(url))) {
        message.error(ACTION_MESSAGES.openUrlFailed)
        return false
      }
      message.success(ACTION_MESSAGES.openUrlSuccess)
      useVaultStore.getState().markCredentialUsed(credentialId)
      return true
    },
    [message]
  )

  const quickLogin = useCallback(
    async (credentialId: string, url: string, username: string): Promise<boolean> => {
      if (!(await openWebsite(url))) {
        message.error(ACTION_MESSAGES.openUrlFailed)
        return false
      }
      if (!(await copyToClipboard(username, 'username'))) {
        message.success(ACTION_MESSAGES.openUrlSuccess)
        message.error(ACTION_MESSAGES.copyFailed)
        return false
      }
      message.success(ACTION_MESSAGES.quickLoginSuccess)
      useVaultStore.getState().markCredentialUsed(credentialId)
      return true
    },
    [message]
  )

  return { copyField, openUrl, quickLogin }
}
