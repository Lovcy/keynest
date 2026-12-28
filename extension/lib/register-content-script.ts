/**
 * 运行时注册 content script。
 *
 * 用 `chrome.scripting.registerContentScripts` 而不是 manifest 的静态声明：
 * 注册幂等，重复调用不会重复注入。脚本注入后仍只监听密码框聚焦，不自动查询。
 */
export const CONTENT_SCRIPT_REGISTRATION_ID = 'keynest-content'

/** 注入到每个 http(s) 顶层文档；`allFrames: false` 表示不进入 iframe。 */
export const CONTENT_SCRIPT_MATCHES: readonly string[] = ['http://*/*', 'https://*/*']

export interface RegisteredContentScript {
  id: string
}

export interface RegisterContentScriptOptions {
  id: string
  matches: string[]
  js: string[]
  runAt: 'document_idle'
  allFrames: boolean
}

export interface ScriptingApi {
  getRegisteredContentScripts(filter?: { ids?: string[] }): Promise<RegisteredContentScript[]>
  registerContentScripts(scripts: RegisterContentScriptOptions[]): Promise<void>
}

export interface EnsureRegistrationOptions {
  scriptFileName?: string
  matches?: readonly string[]
}

/**
 * 确保 content script 已注册。
 * 抛出异常时由调用方吞掉，扩展其余功能不受影响。
 */
export async function ensureContentScriptRegistration(
  scripting: ScriptingApi,
  options: EnsureRegistrationOptions = {}
): Promise<void> {
  const existing = await scripting.getRegisteredContentScripts({
    ids: [CONTENT_SCRIPT_REGISTRATION_ID]
  })
  if (existing.length > 0) return

  await scripting.registerContentScripts([
    {
      id: CONTENT_SCRIPT_REGISTRATION_ID,
      matches: [...(options.matches ?? CONTENT_SCRIPT_MATCHES)],
      js: [options.scriptFileName ?? 'content.js'],
      runAt: 'document_idle',
      allFrames: false
    }
  ])
}
