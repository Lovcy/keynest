import { openUrlInputSchema, clipboardCopyInputSchema } from '@shared/schemas/actions'
import type { CopyResult } from '@shared/types/ipc'
import { normalizeOptionalUrl } from '@shared/url'
import type { ClipboardService } from '../services/clipboard'
import { VaultError } from '../services/errors'
import type { SessionService } from '../services/session'
import { parseInput } from './handlers'

export interface ShellOpener {
  openExternal(url: string): Promise<void>
}

export interface ActionHandlerDeps {
  session: SessionService
  clipboard: ClipboardService
  shell: ShellOpener
}

export interface ActionHandlers {
  copy(input: unknown): Promise<CopyResult>
  clear(): Promise<void>
  openUrl(input: unknown): Promise<void>
}

function assertUnlocked(session: SessionService): void {
  if (session.getSession().status !== 'unlocked') {
    throw new VaultError('E_LOCKED')
  }
}

export function createActionHandlers(deps: ActionHandlerDeps): ActionHandlers {
  return {
    async copy(input) {
      assertUnlocked(deps.session)
      const parsed = parseInput(clipboardCopyInputSchema, input)
      return deps.clipboard.copy(parsed.value, parsed.kind, deps.session.getClipboardClearSeconds())
    },

    async clear() {
      await deps.clipboard.clearIfOwned()
    },

    async openUrl(input) {
      assertUnlocked(deps.session)
      const parsed = parseInput(openUrlInputSchema, input)
      const url = normalizeOptionalUrl(parsed.url)
      if (url === null || url === '') throw new VaultError('E_INVALID_URL')

      try {
        await deps.shell.openExternal(url)
      } catch {
        throw new VaultError('E_OPEN_URL_FAILED')
      }
    }
  }
}
