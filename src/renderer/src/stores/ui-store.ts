import { create } from 'zustand'
import type { CredentialType } from '@shared/types/vault'

interface OverlayState {
  credentialFormOpen: boolean
  categoryManagerOpen: boolean
  transferOpen: boolean
}

interface UiState extends OverlayState {
  searchQuery: string
  typeFilter: CredentialType | null
  categoryId: string | null
  tagIds: string[]
  backupReminderDismissed: boolean
  setSearchQuery: (searchQuery: string) => void
  setTypeFilter: (typeFilter: CredentialType | null) => void
  setFilters: (filters: {
    type?: CredentialType | null
    categoryId?: string | null
    tagIds?: string[]
  }) => void
  dismissBackupReminder: () => void
  resetFilters: () => void
  openCredentialForm: () => void
  closeCredentialForm: () => void
  openCategoryManager: () => void
  closeCategoryManager: () => void
  openTransfer: () => void
  closeTransfer: () => void
  closeOverlays: () => void
}

function initialFilters(): Pick<UiState, 'searchQuery' | 'typeFilter' | 'categoryId' | 'tagIds'> {
  return {
    searchQuery: '',
    typeFilter: null,
    categoryId: null,
    tagIds: []
  }
}

function closedOverlays(): OverlayState {
  return {
    credentialFormOpen: false,
    categoryManagerOpen: false,
    transferOpen: false
  }
}

/** 首页搜索、类型/分类/标签筛选与弹窗开关的 UI 状态；锁定或关闭时整体重置。 */
export const useUiStore = create<UiState>((set) => ({
  ...initialFilters(),
  ...closedOverlays(),
  backupReminderDismissed: false,
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setTypeFilter: (typeFilter) => set({ typeFilter }),
  setFilters: (filters) => set((state) => ({ ...state, ...filters })),
  dismissBackupReminder: () => set({ backupReminderDismissed: true }),
  resetFilters: () => set(initialFilters()),
  openCredentialForm: () => set({ credentialFormOpen: true }),
  closeCredentialForm: () => set({ credentialFormOpen: false }),
  openCategoryManager: () => set({ categoryManagerOpen: true }),
  closeCategoryManager: () => set({ categoryManagerOpen: false }),
  openTransfer: () => set({ transferOpen: true }),
  closeTransfer: () => set({ transferOpen: false }),
  closeOverlays: () => set(closedOverlays())
}))
