import { beforeEach, describe, expect, it } from 'vitest'
import { useUiStore } from '../../../renderer/src/stores/ui-store'

beforeEach(() => {
  useUiStore.getState().resetFilters()
  useUiStore.setState({ backupReminderDismissed: false })
})

describe('首页 UI 状态', () => {
  it('分别更新搜索词、类型、分类与标签', () => {
    const state = useUiStore.getState()
    state.setSearchQuery('alpha')
    state.setTypeFilter('bank-card')
    state.setFilters({ categoryId: 'cat-1', tagIds: ['tag-1', 'tag-2'] })

    expect(useUiStore.getState()).toMatchObject({
      searchQuery: 'alpha',
      typeFilter: 'bank-card',
      categoryId: 'cat-1',
      tagIds: ['tag-1', 'tag-2']
    })
  })

  it('整体重置搜索与筛选', () => {
    useUiStore.getState().setSearchQuery('alpha')
    useUiStore.getState().setTypeFilter('game')
    useUiStore.getState().setFilters({ categoryId: 'cat-1', tagIds: ['tag-1'] })

    useUiStore.getState().resetFilters()

    expect(useUiStore.getState()).toMatchObject({
      searchQuery: '',
      typeFilter: null,
      categoryId: null,
      tagIds: []
    })
  })

  it('关闭备份提醒后在筛选重置与重新解锁时仍保持隐藏', () => {
    useUiStore.getState().dismissBackupReminder()
    useUiStore.getState().resetFilters()

    expect(useUiStore.getState().backupReminderDismissed).toBe(true)
  })

  it('切换视图模式，清除筛选时保留视图，锁定重置时回到网格', () => {
    useUiStore.getState().setViewMode('list')
    useUiStore.getState().setSearchQuery('alpha')
    useUiStore.getState().setTypeFilter('game')

    useUiStore.getState().clearFilters()

    expect(useUiStore.getState()).toMatchObject({
      viewMode: 'list',
      searchQuery: '',
      typeFilter: null
    })

    useUiStore.getState().resetFilters()

    expect(useUiStore.getState().viewMode).toBe('grid')
  })
})
