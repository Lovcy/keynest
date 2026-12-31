import type { FillDataResult } from '@shared/types/bridge'
import { FILL_MESSAGE_TYPE, READ_LOGIN_FIELDS_MESSAGE_TYPE } from './lib/content-script'
import type { FillReply, LoginFieldsReply } from './lib/content-script'
import { createBridgeClient } from './lib/bridge-client'
import type { LoginFields } from './lib/fill-fields'
import { connectBridgePort } from './lib/native-port'
import { startPopup } from './lib/popup-controller'
import type { FillOutcome, PopupTarget } from './lib/popup-controller'
import { originOf, pickTargetTab } from './lib/tab-target'

const root = document.getElementById('app')
if (root === null) throw new Error('popup 根节点缺失')

const connectNative = connectBridgePort(
  (name) => chrome.runtime.connectNative(name),
  () => {
    // 读一次即视为已处理，Chrome 不再把它记进扩展错误页。
    void chrome.runtime.lastError
  }
)

const client = createBridgeClient({ connectNative })

async function resolveTarget(): Promise<PopupTarget | null> {
  const tabs = await chrome.tabs.query({})
  const tab = pickTargetTab(
    tabs.map((item) => ({ id: item.id, url: item.url, active: item.active }))
  )
  if (tab?.id === undefined) return null

  const origin = originOf(tab.url)
  return origin === null ? null : { tabId: tab.id, origin }
}

async function injectAndFill(target: PopupTarget, values: FillDataResult): Promise<FillOutcome> {
  try {
    await chrome.scripting.executeScript({ target: { tabId: target.tabId }, files: ['content.js'] })
    const reply = (await chrome.tabs.sendMessage(target.tabId, {
      type: FILL_MESSAGE_TYPE,
      username: values.username,
      password: values.password
    })) as FillReply | undefined

    if (reply?.ok === true) return { ok: true }
    return { ok: false, reason: reply?.reason ?? 'FILL_FAILED' }
  } catch {
    return { ok: false, reason: 'FILL_FAILED' }
  }
}

async function captureLoginFields(target: PopupTarget): Promise<LoginFields | null> {
  try {
    await chrome.scripting.executeScript({ target: { tabId: target.tabId }, files: ['content.js'] })
    const reply = (await chrome.tabs.sendMessage(target.tabId, {
      type: READ_LOGIN_FIELDS_MESSAGE_TYPE
    })) as LoginFieldsReply | undefined

    if (reply?.ok !== true) return null
    return { username: reply.username ?? '', password: reply.password ?? '' }
  } catch {
    return null
  }
}

window.addEventListener('unload', () => {
  client.dispose()
})

startPopup({ root, client, resolveTarget, injectAndFill, captureLoginFields })
