import { create } from 'zustand'
import type { CredentialViewMode } from '@shared/types/settings'
import type { CredentialType } from '@shared/types/vault'

interface OverlayState {
  credentialFormOpen: boolean
  tagManagerOpen: boolean
  transferOpen: boolean
}

interface UiState extends OverlayState {
  searchQuery: string
  typeFilter: CredentialType | null
  tagIds: string[]
  /** 视图模式的即时渲染值；持久化值在 settings.homeViewMode。 */
  viewMode: CredentialViewMode
  backupReminderDismissed: boolean
  setSearchQuery: (searchQuery: string) => void
  setTypeFilter: (typeFilter: CredentialType | null) => void
  setFilters: (filters: { type?: CredentialType | null; tagIds?: string[] }) => void
  setViewMode: (viewMode: CredentialViewMode) => void
  dismissBackupReminder: () => void
  resetFilters: () => void
  clearFilters: () => void
  openCredentialForm: () => void
  closeCredentialForm: () => void
  openTagManager: () => void
  closeTagManager: () => void
  openTransfer: () => void
  closeTransfer: () => void
  closeOverlays: () => void
}

function initialFilters(): Pick<UiState, 'searchQuery' | 'typeFilter' | 'tagIds'> {
  return {
    searchQuery: '',
    typeFilter: null,
    tagIds: []
  }
}

function initialUi(): Pick<UiState, 'searchQuery' | 'typeFilter' | 'tagIds' | 'viewMode'> {
  return { ...initialFilters(), viewMode: 'list' }
}

function closedOverlays(): OverlayState {
  return {
    credentialFormOpen: false,
    tagManagerOpen: false,
    transferOpen: false
  }
}

/** 首页搜索、筛选、视图模式与弹窗开关的 UI 状态；锁定或关闭时整体重置。 */
export const useUiStore = create<UiState>((set) => ({
  ...initialUi(),
  ...closedOverlays(),
  backupReminderDismissed: false,
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setTypeFilter: (typeFilter) => set({ typeFilter }),
  setFilters: (filters) => set((state) => ({ ...state, ...filters })),
  setViewMode: (viewMode) => set({ viewMode }),
  dismissBackupReminder: () => set({ backupReminderDismissed: true }),
  resetFilters: () => set(initialUi()),
  clearFilters: () => set(initialFilters()),
  openCredentialForm: () => set({ credentialFormOpen: true }),
  closeCredentialForm: () => set({ credentialFormOpen: false }),
  openTagManager: () => set({ tagManagerOpen: true }),
  closeTagManager: () => set({ tagManagerOpen: false }),
  openTransfer: () => set({ transferOpen: true }),
  closeTransfer: () => set({ transferOpen: false }),
  closeOverlays: () => set(closedOverlays())
}))
