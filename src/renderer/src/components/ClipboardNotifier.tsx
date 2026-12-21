import { useEffect } from 'react'
import { App } from 'antd'
import { ACTION_MESSAGES } from '../lib/action-feedback'

export function ClipboardNotifier() {
  const { message } = App.useApp()

  useEffect(() => {
    if (typeof window === 'undefined' || !window.workbench) return
    return window.workbench.events.onClipboardCleared((event) => {
      if (event.cleared) message.success(ACTION_MESSAGES.clipboardCleared)
      else message.warning(ACTION_MESSAGES.clipboardClearFailed)
    })
  }, [message])

  return null
}
