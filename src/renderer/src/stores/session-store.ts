import { create } from 'zustand'
import type { SessionSnapshot, SessionStatus } from '@shared/types/ipc'

interface SessionState {
  status: SessionStatus
  filePath: string | null
  vaultName: string | null
  bootstrapped: boolean
  lockReason: string | null
  error: string | null
  startupFallback: 'open-vault' | null
  applySnapshot: (snapshot: SessionSnapshot) => void
  markLocked: (reason: string) => void
  resetToWelcome: () => void
  setBootstrapped: (bootstrapped: boolean) => void
  setError: (error: string | null) => void
  setStartupFallback: (fallback: 'open-vault' | null) => void
  setVaultName: (vaultName: string | null) => void
}

const initialState = {
  status: 'boot' as SessionStatus,
  filePath: null,
  vaultName: null,
  bootstrapped: false,
  lockReason: null,
  error: null,
  startupFallback: null as 'open-vault' | null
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
  setVaultName: (vaultName) => set({ vaultName })
}))
