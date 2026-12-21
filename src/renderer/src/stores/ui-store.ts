import { create } from 'zustand'
import type { CredentialType } from '@shared/types/vault'

interface UiState {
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
}

function initialFilters(): Pick<UiState, 'searchQuery' | 'typeFilter' | 'categoryId' | 'tagIds'> {
  return {
    searchQuery: '',
    typeFilter: null,
    categoryId: null,
    tagIds: []
  }
}

/** 首页搜索、类型/分类/标签筛选与弹窗开关的 UI 状态；锁定或关闭时整体重置。 */
export const useUiStore = create<UiState>((set) => ({
  ...initialFilters(),
  backupReminderDismissed: false,
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setTypeFilter: (typeFilter) => set({ typeFilter }),
  setFilters: (filters) => set((state) => ({ ...state, ...filters })),
  dismissBackupReminder: () => set({ backupReminderDismissed: true }),
  resetFilters: () => set(initialFilters())
}))
