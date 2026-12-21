import {
  PlusOutlined,
  SearchOutlined,
  SettingOutlined,
  SwapOutlined,
  TagsOutlined
} from '@ant-design/icons'
import { Alert, Button, Card, Empty, Input, Select, Space, Tag, Typography } from 'antd'
import { useWindowVirtualizer } from '@tanstack/react-virtual'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CREDENTIAL_TYPES,
  getCredentialTypeLabel,
  getFavoriteCredentials,
  getRecentCredentials,
  sortCredentialsForHome
} from '@shared/credentials'
import {
  SEARCH_DEBOUNCE_MS,
  buildSearchIndex,
  hasSearchCriteria,
  searchCredentials
} from '@shared/search'
import type { Credential, CredentialType } from '@shared/types/vault'
import { shouldShowBackupReminder } from '@shared/backup-reminder'
import { CategoryTagManagerModal } from '../components/credentials/CategoryTagManagerModal'
import { CredentialCard } from '../components/credentials/CredentialCard'
import { CredentialFormDrawer } from '../components/credentials/CredentialFormDrawer'
import { TransferDialog } from '../components/transfer/TransferDialog'
import { useSessionStore } from '../stores/session-store'
import { useSettingsStore } from '../stores/settings-store'
import { useUiStore } from '../stores/ui-store'
import { useVaultStore } from '../stores/vault-store'

const RECENT_PREVIEW_LIMIT = 6

export function HomePage() {
  const navigate = useNavigate()
  const status = useSessionStore((state) => state.status)
  const vaultName = useSessionStore((state) => state.vaultName)
  const payload = useVaultStore((state) => state.payload)
  const saveError = useVaultStore((state) => state.saveError)
  const searchQuery = useUiStore((state) => state.searchQuery)
  const typeFilter = useUiStore((state) => state.typeFilter)
  const categoryId = useUiStore((state) => state.categoryId)
  const tagIds = useUiStore((state) => state.tagIds)
  const setSearchQuery = useUiStore((state) => state.setSearchQuery)
  const setTypeFilter = useUiStore((state) => state.setTypeFilter)
  const setFilters = useUiStore((state) => state.setFilters)
  const resetFilters = useUiStore((state) => state.resetFilters)
  const backupReminderDismissed = useUiStore((state) => state.backupReminderDismissed)
  const dismissBackupReminder = useUiStore((state) => state.dismissBackupReminder)
  const backupReminderEnabled = useSettingsStore((state) => state.settings.backupReminderEnabled)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [managerOpen, setManagerOpen] = useState(false)
  const [transferOpen, setTransferOpen] = useState(false)
  const [searchInput, setSearchInput] = useState(searchQuery)
  const gridRef = useRef<HTMLDivElement>(null)
  const [gridColumns, setGridColumns] = useState(1)
  const [gridScrollMargin, setGridScrollMargin] = useState(0)

  useEffect(() => {
    if (status === 'welcome') navigate('/welcome', { replace: true })
    else if (status === 'locked') navigate('/locked', { replace: true })
  }, [status, navigate])

  useEffect(() => {
    setSearchInput(searchQuery)
  }, [searchQuery])

  useEffect(() => {
    if (searchInput === searchQuery) return
    const timer = setTimeout(() => setSearchQuery(searchInput), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [searchInput, searchQuery, setSearchQuery])

  const categories = payload?.categories ?? []
  const tags = payload?.tags ?? []

  useEffect(() => {
    if (!payload) return
    if (categoryId && !payload.categories.some((category) => category.id === categoryId)) {
      setFilters({ categoryId: null })
    }
    if (tagIds.some((tagId) => !payload.tags.some((tag) => tag.id === tagId))) {
      setFilters({ tagIds: tagIds.filter((tagId) => payload.tags.some((tag) => tag.id === tagId)) })
    }
  }, [payload, categoryId, tagIds, setFilters])

  const handleLock = async (): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }
    setError(null)
    setBusy(true)
    try {
      const result = await window.workbench.vault.lock({ reason: 'manual' })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      useVaultStore.getState().clear()
      useSessionStore.getState().markLocked('manual')
      navigate('/locked', { replace: true })
    } finally {
      setBusy(false)
    }
  }

  const handleClose = async (): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }
    setError(null)
    setBusy(true)
    try {
      const result = await window.workbench.vault.close()
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      useVaultStore.getState().clear()
      useSessionStore.getState().resetToWelcome()
      navigate('/welcome', { replace: true })
    } finally {
      setBusy(false)
    }
  }

  const handleClearAll = (): void => {
    setSearchInput('')
    resetFilters()
  }

  const allCredentials = useMemo(() => payload?.credentials ?? [], [payload])
  const sortedCredentials = useMemo(() => sortCredentialsForHome(allCredentials), [allCredentials])
  const favoriteCredentials = useMemo(
    () => getFavoriteCredentials(allCredentials),
    [allCredentials]
  )
  const recentCredentials = useMemo(
    () => getRecentCredentials(allCredentials, RECENT_PREVIEW_LIMIT),
    [allCredentials]
  )
  const searchIndex = useMemo(() => (payload ? buildSearchIndex(payload) : null), [payload])
  const matches = useMemo(
    () =>
      searchIndex
        ? searchCredentials(searchIndex, {
            query: searchQuery,
            type: typeFilter,
            categoryId,
            tagIds
          })
        : [],
    [searchIndex, searchQuery, typeFilter, categoryId, tagIds]
  )
  const hasCriteria = hasSearchCriteria({
    query: searchQuery,
    type: typeFilter,
    categoryId,
    tagIds
  })
  const showBackupReminder = payload
    ? shouldShowBackupReminder({
        payload,
        enabled: backupReminderEnabled,
        now: Date.now(),
        dismissed: backupReminderDismissed
      })
    : false

  const categoryNames = new Map(categories.map((category) => [category.id, category.name]))
  const tagNames = new Map(tags.map((tag) => [tag.id, tag.name]))
  const credentialById = new Map(allCredentials.map((credential) => [credential.id, credential]))

  const visibleCredentials = hasCriteria
    ? matches.flatMap((match) => {
        const credential = credentialById.get(match.credentialId)
        return credential ? [{ credential, matchedItemName: match.matchedItem?.name ?? null }] : []
      })
    : sortedCredentials.map((credential) => ({ credential, matchedItemName: null }))

  useLayoutEffect(() => {
    const element = gridRef.current
    if (!element) return
    const update = (): void => {
      const gap = 16
      const columns = Math.max(1, Math.floor((element.clientWidth + gap) / (320 + gap)))
      setGridColumns((current) => (current === columns ? current : columns))
      const margin = element.getBoundingClientRect().top + window.scrollY
      setGridScrollMargin((current) => (Math.abs(current - margin) < 0.5 ? current : margin))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [visibleCredentials.length, hasCriteria])

  const virtualRowCount = Math.ceil(visibleCredentials.length / gridColumns)
  const credentialVirtualizer = useWindowVirtualizer({
    count: virtualRowCount,
    estimateSize: () => 220,
    overscan: 4,
    scrollMargin: gridScrollMargin
  })

  const renderCard = (credential: Credential, matchedItemName: string | null = null): ReactNode => (
    <CredentialCard
      key={credential.id}
      credential={credential}
      categoryName={
        credential.categoryId ? (categoryNames.get(credential.categoryId) ?? null) : null
      }
      tagNames={credential.tagIds
        .map((tagId) => tagNames.get(tagId))
        .filter((name): name is string => Boolean(name))}
      image={credential.imageId ? (payload?.images[credential.imageId] ?? null) : null}
      matchedItemName={matchedItemName}
    />
  )

  return (
    <main className="home-shell">
      <Space direction="vertical" size="large" style={{ width: '100%' }}>
        <header className="home-header">
          <div>
            <Typography.Title level={2} style={{ marginBottom: 4 }}>
              {vaultName ?? '密码工作台'}
            </Typography.Title>
            <Space wrap>
              <Tag color="green">已解锁 · 本地加密</Tag>
              <Typography.Text type="secondary">
                {payload?.credentials.length ?? 0} 条凭据
              </Typography.Text>
            </Space>
          </div>
          <Space wrap>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setFormOpen(true)}>
              添加凭据
            </Button>
            <Button icon={<TagsOutlined />} onClick={() => setManagerOpen(true)}>
              分类与标签
            </Button>
            {status === 'unlocked' ? (
              <Button icon={<SwapOutlined />} onClick={() => setTransferOpen(true)}>
                导入 / 导出
              </Button>
            ) : null}
            <Button icon={<SettingOutlined />} onClick={() => navigate('/vault/settings')}>
              设置
            </Button>
            <Button onClick={() => void handleLock()} loading={busy}>
              锁定
            </Button>
            <Button danger onClick={() => void handleClose()} loading={busy}>
              关闭密码库
            </Button>
          </Space>
        </header>

        {error ? <Alert type="error" showIcon message={error} /> : null}
        {saveError ? <Alert type="error" showIcon message={saveError.message} /> : null}

        {showBackupReminder ? (
          <Alert
            type="warning"
            showIcon
            message="建议导出加密备份"
            description="当前密码库存在未备份的修改。导出会生成完整的加密备份文件，不会上传任何数据。"
            action={
              <Space direction="vertical" size="small">
                <Button size="small" type="primary" onClick={() => setTransferOpen(true)}>
                  去导出
                </Button>
                <Button size="small" onClick={dismissBackupReminder}>
                  关闭提醒
                </Button>
              </Space>
            }
          />
        ) : null}

        <div className="home-toolbar">
          <Input
            allowClear
            aria-label="搜索凭据"
            placeholder="搜索名称、账号项、网址、分类或标签"
            prefix={<SearchOutlined />}
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />
          <Space wrap>
            <Select
              allowClear
              aria-label="筛选类型"
              placeholder="全部类型"
              style={{ width: 140 }}
              value={typeFilter ?? undefined}
              options={CREDENTIAL_TYPES.map((type) => ({
                value: type,
                label: getCredentialTypeLabel(type)
              }))}
              onChange={(value?: CredentialType) => setTypeFilter(value ?? null)}
            />
            <Select
              allowClear
              aria-label="筛选分类"
              placeholder="全部分类"
              style={{ width: 160 }}
              value={categoryId ?? undefined}
              options={categories.map((category) => ({
                value: category.id,
                label: category.name
              }))}
              onChange={(value?: string) => setFilters({ categoryId: value ?? null })}
            />
            <Select
              allowClear
              mode="multiple"
              aria-label="筛选标签"
              placeholder="全部标签"
              style={{ minWidth: 180 }}
              value={tagIds}
              options={tags.map((tag) => ({ value: tag.id, label: tag.name }))}
              onChange={(values: string[]) => setFilters({ tagIds: values })}
            />
            {hasCriteria ? <Button onClick={handleClearAll}>清除全部条件</Button> : null}
          </Space>
        </div>

        {!hasCriteria && favoriteCredentials.length > 0 ? (
          <section className="home-section" data-testid="favorite-preview">
            <Typography.Title level={4}>我的收藏</Typography.Title>
            <div className="credential-grid">
              {favoriteCredentials.map((credential) => renderCard(credential))}
            </div>
          </section>
        ) : null}

        {!hasCriteria && recentCredentials.length > 0 ? (
          <section className="home-section" data-testid="recent-preview">
            <Typography.Title level={4}>最近使用</Typography.Title>
            <div className="credential-grid">
              {recentCredentials.map((credential) => renderCard(credential))}
            </div>
          </section>
        ) : null}

        <section className="home-section" data-testid="all-credentials">
          <Typography.Title level={4}>{hasCriteria ? '搜索结果' : '全部凭据'}</Typography.Title>
          {allCredentials.length === 0 ? (
            <Card>
              <Empty description="还没有凭据">
                <Button type="primary" icon={<PlusOutlined />} onClick={() => setFormOpen(true)}>
                  添加第一条凭据
                </Button>
              </Empty>
            </Card>
          ) : visibleCredentials.length === 0 ? (
            <Card>
              <Empty description="没有匹配的凭据">
                <Button onClick={handleClearAll}>清除全部条件</Button>
              </Empty>
            </Card>
          ) : (
            <div
              ref={gridRef}
              data-testid="credential-grid"
              style={{
                height: credentialVirtualizer.getTotalSize(),
                position: 'relative',
                width: '100%'
              }}
            >
              {credentialVirtualizer.getVirtualItems().map((virtualRow) => {
                const rowItems = visibleCredentials.slice(
                  virtualRow.index * gridColumns,
                  (virtualRow.index + 1) * gridColumns
                )
                return (
                  <div
                    key={virtualRow.key}
                    data-index={virtualRow.index}
                    ref={credentialVirtualizer.measureElement}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      paddingBottom: 16,
                      transform: `translateY(${
                        virtualRow.start - credentialVirtualizer.options.scrollMargin
                      }px)`
                    }}
                  >
                    <div
                      className="credential-grid"
                      style={{
                        gridTemplateColumns: `repeat(${gridColumns}, minmax(0, 1fr))`
                      }}
                    >
                      {rowItems.map(({ credential, matchedItemName }) =>
                        renderCard(credential, matchedItemName)
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </Space>

      <CredentialFormDrawer open={formOpen} initial={null} onClose={() => setFormOpen(false)} />
      <CategoryTagManagerModal open={managerOpen} onClose={() => setManagerOpen(false)} />
      <TransferDialog open={transferOpen} onClose={() => setTransferOpen(false)} />
    </main>
  )
}
