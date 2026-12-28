import { create } from 'zustand'
import type { SessionSnapshot, SessionStatus } from '@shared/types/ipc'
import type { VaultLibraryEntry } from '@shared/types/settings'

interface SessionState {
  status: SessionStatus
  filePath: string | null
  vaultName: string | null
  bootstrapped: boolean
  lockReason: string | null
  error: string | null
  startupFallback: 'open-vault' | null
  /** 密码库清单：只含路径、别名与时间戳，不含任何凭据内容。 */
  vaultLibrary: VaultLibraryEntry[]
  applySnapshot: (snapshot: SessionSnapshot) => void
  markLocked: (reason: string) => void
  resetToWelcome: () => void
  setBootstrapped: (bootstrapped: boolean) => void
  setError: (error: string | null) => void
  setStartupFallback: (fallback: 'open-vault' | null) => void
  setVaultName: (vaultName: string | null) => void
  setVaultLibrary: (entries: VaultLibraryEntry[]) => void
  loadVaultLibrary: () => Promise<void>
}

const initialState = {
  status: 'boot' as SessionStatus,
  filePath: null,
  vaultName: null,
  bootstrapped: false,
  lockReason: null,
  error: null,
  startupFallback: null as 'open-vault' | null,
  vaultLibrary: [] as VaultLibraryEntry[]
}

export const useSessionStore = create<SessionState>((set) => ({
  ...initialState,
  applySnapshot: (snapshot) =>
    set({
      status: snapshot.status,
      filePath: snapshot.filePath,
      vaultName: snapshot.vaultName,
      lockReason: snapshot.lockReason ?? null,
      error: null,
      startupFallback: null
    }),
  markLocked: (reason) => set({ status: 'locked', lockReason: reason, error: null }),
  resetToWelcome: () =>
    set({
      status: 'welcome',
      filePath: null,
      vaultName: null,
      lockReason: null,
      startupFallback: null
    }),
  setBootstrapped: (bootstrapped) => set({ bootstrapped }),
  setError: (error) => set({ error }),
  setStartupFallback: (startupFallback) => set({ startupFallback }),
  setVaultName: (vaultName) => set({ vaultName }),
  setVaultLibrary: (entries) => set({ vaultLibrary: entries }),
  loadVaultLibrary: async () => {
    if (typeof window === 'undefined' || !window.workbench) return
    const result = await window.workbench.vault.libraryList()
    if (result.ok) set({ vaultLibrary: result.data.vaultLibrary })
  }
}))
