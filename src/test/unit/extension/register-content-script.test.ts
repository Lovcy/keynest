import { describe, expect, it, vi } from 'vitest'
import {
  CONTENT_SCRIPT_MATCHES,
  CONTENT_SCRIPT_REGISTRATION_ID,
  ensureContentScriptRegistration,
  type ScriptingApi
} from '../../../../extension/lib/register-content-script'

function createScripting(existing: { id: string }[] = []) {
  const getRegisteredContentScripts = vi.fn(async () => existing)
  const registerContentScripts = vi.fn(async () => undefined)
  const api: ScriptingApi = { getRegisteredContentScripts, registerContentScripts }
  return { api, getRegisteredContentScripts, registerContentScripts }
}

describe('ensureContentScriptRegistration', () => {
  it('未注册时注册一次', async () => {
    const { api, getRegisteredContentScripts, registerContentScripts } = createScripting()

    await ensureContentScriptRegistration(api)

    expect(getRegisteredContentScripts).toHaveBeenCalledWith({
      ids: [CONTENT_SCRIPT_REGISTRATION_ID]
    })
    expect(registerContentScripts).toHaveBeenCalledTimes(1)
  })

  it('注册参数只注入顶层文档', async () => {
    const { api, registerContentScripts } = createScripting()

    await ensureContentScriptRegistration(api)

    const [scripts] = registerContentScripts.mock.calls[0] as unknown as [
      { id: string; allFrames: boolean; matches: string[]; js: string[] }[]
    ]
    expect(scripts[0]?.id).toBe(CONTENT_SCRIPT_REGISTRATION_ID)
    expect(scripts[0]?.allFrames).toBe(false)
    expect(scripts[0]?.matches).toEqual([...CONTENT_SCRIPT_MATCHES])
    expect(scripts[0]?.js).toEqual(['content.js'])
  })

  it('已注册时不重复注册', async () => {
    const { api, registerContentScripts } = createScripting([
      { id: CONTENT_SCRIPT_REGISTRATION_ID }
    ])

    await ensureContentScriptRegistration(api)

    expect(registerContentScripts).not.toHaveBeenCalled()
  })

  it('注册抛错时向上抛出，由调用方降级', async () => {
    const { api } = createScripting()
    api.registerContentScripts = vi.fn(async () => {
      throw new Error('scripting unavailable')
    })

    await expect(ensureContentScriptRegistration(api)).rejects.toThrow('scripting unavailable')
  })
})
