/**
 * 浏览器保存请求的界面侧处理。
 *
 * 界面是密码库的唯一写入者：这里把扩展提交的内容合并进当前 store，
 * 走既有保存链路落盘，再把结果回执给主进程。
 */
import type { BrowserSaveRequest } from '@shared/types/bridge'
import { flushVaultSave, useVaultStore } from '../stores/vault-store'

function api(): Window['workbench'] | undefined {
  return typeof window === 'undefined' ? undefined : window.workbench
}

/** 处理一次浏览器保存请求；任何分支都会回执，避免主进程等到超时。 */
export async function handleBrowserSaveRequest(request: BrowserSaveRequest): Promise<void> {
  const workbench = api()
  if (!workbench) return

  const reply = (
    payload: Parameters<Window['workbench']['browser']['saveReply']>[0]
  ): Promise<unknown> => workbench.browser.saveReply(payload)

  const outcome = useVaultStore.getState().applyBrowserSave(request.payload)

  if (outcome.status === 'duplicate') {
    await reply({ correlationId: request.correlationId, errorCode: 'E_ACCOUNT_EXISTS' })
    return
  }

  if (outcome.status === 'locked') {
    await reply({ correlationId: request.correlationId, errorCode: 'E_LOCKED' })
    return
  }

  if (outcome.status === 'failed') {
    const code = useVaultStore.getState().saveError?.code ?? 'E_SAVE_FAILED'
    await reply({ correlationId: request.correlationId, errorCode: code })
    return
  }

  await flushVaultSave()

  const saveError = useVaultStore.getState().saveError
  if (saveError) {
    await reply({ correlationId: request.correlationId, errorCode: saveError.code })
    return
  }

  await reply({ correlationId: request.correlationId, result: outcome.result })
}

/** 订阅浏览器保存请求；返回取消订阅函数。 */
export function installBrowserSaveHandler(): () => void {
  const workbench = api()
  if (!workbench) return () => undefined
  return workbench.events.onBrowserSaveRequest((request) => {
    void handleBrowserSaveRequest(request)
  })
}
