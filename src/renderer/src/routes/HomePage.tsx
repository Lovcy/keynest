import {
  AppstoreOutlined,
  ClockCircleOutlined,
  PlusOutlined,
  SearchOutlined,
  StarOutlined,
  UnorderedListOutlined
} from '@ant-design/icons'
import { Alert, Button, Card, Empty, Input, Select, Space, Typography } from 'antd'
import { useVirtualizer } from '@tanstack/react-virtual'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { APP_NAME } from '@shared/constants'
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
  countCredentialFacets,
  hasSearchCriteria,
  searchCredentials
} from '@shared/search'
import type { Credential, CredentialType } from '@shared/types/vault'
import { shouldShowBackupReminder } from '@shared/backup-reminder'
import { CredentialCard } from '../components/credentials/CredentialCard'
import { IconButton } from '../components/ui/IconButton'
import { getCredentialGridColumns } from '../lib/grid'
import { useSessionStore } from '../stores/session-store'
import { useSettingsStore } from '../stores/settings-store'
import { useUiStore } from '../stores/ui-store'
import { useVaultStore } from '../stores/vault-store'

const RECENT_PREVIEW_LIMIT = 6

interface FilterOption<Value extends string> {
  value: Value
  label: string
  count: number
}

interface SectionHeadingProps {
  icon: ReactNode
  title: string
  description: string
}

function SectionHeading({ icon, title, description }: SectionHeadingProps) {
  return (
    <header className="home-section-header">
      <div className="home-section-heading">
        <Typography.Title level={4} className="home-section-title">
          <span className="home-section-icon" aria-hidden="true">
            {icon}
          </span>
          {title}
        </Typography.Title>
        <Typography.Text type="secondary" className="home-section-description">
          {description}
        </Typography.Text>
      </div>
    </header>
  )
}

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
  const clearFilters = useUiStore((state) => state.clearFilters)
  const viewMode = useUiStore((state) => state.viewMode)
  const setViewMode = useUiStore((state) => state.setViewMode)
  const backupReminderDismissed = useUiStore((state) => state.backupReminderDismissed)
  const dismissBackupReminder = useUiStore((state) => state.dismissBackupReminder)
  const backupReminderEnabled = useSettingsStore((state) => state.settings.backupReminderEnabled)
  const openCredentialForm = useUiStore((state) => state.openCredentialForm)
  const openTransfer = useUiStore((state) => state.openTransfer)
  const [searchInput, setSearchInput] = useState(searchQuery)
  const gridRef = useRef<HTMLDivElement>(null)
  const [gridColumns, setGridColumns] = useState(1)
  const [gridScrollMargin, setGridScrollMargin] = useState(0)
  const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null)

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

  const handleClearAll = (): void => {
    setSearchInput('')
    clearFilters()
  }

  const allCredentials = useMemo(() => payload?.credentials ?? [], [payload])
  const facetCounts = useMemo(() => countCredentialFacets(allCredentials), [allCredentials])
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
    if (!element) {
      setScrollElement(null)
      return
    }
    setScrollElement(element.closest<HTMLElement>('.vault-main'))
    const update = (): void => {
      const columns = getCredentialGridColumns(element.clientWidth)
      setGridColumns((current) => (current === columns ? current : columns))
      const scrollContainer = element.closest<HTMLElement>('.vault-main')
      const margin = scrollContainer
        ? element.getBoundingClientRect().top -
          scrollContainer.getBoundingClientRect().top +
          scrollContainer.scrollTop
        : element.getBoundingClientRect().top + window.scrollY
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
  }, [visibleCredentials.length, hasCriteria, favoriteCredentials.length, recentCredentials.length])

  const virtualRowCount = Math.ceil(
    visibleCredentials.length / (viewMode === 'list' ? 1 : gridColumns)
  )
  const credentialVirtualizer = useVirtualizer({
    count: virtualRowCount,
    getScrollElement: () => scrollElement,
    estimateSize: () => (viewMode === 'list' ? 72 : 212),
    overscan: 4,
    scrollMargin: gridScrollMargin,
    initialRect: { width: 1024, height: 768 }
  })

  const canVirtualize = scrollElement === null || scrollElement.clientHeight > 0

  const renderCard = (credential: Credential, matchedItemName: string | null = null): ReactNode => (
    <CredentialCard
      key={credential.id}
      credential={credential}
      layout={viewMode}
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

  const sectionClassName = viewMode === 'list' ? 'credential-list' : 'credential-grid'
  const sectionStyle =
    viewMode === 'grid'
      ? { gridTemplateColumns: `repeat(${gridColumns}, minmax(0, 1fr))` }
      : undefined
  const columns = viewMode === 'list' ? 1 : gridColumns

  return (
    <main className="home-shell home-page">
      <Space direction="vertical" size="large" style={{ width: '100%' }}>
        <header className="home-header">
          <div>
            <Typography.Title level={2} style={{ marginBottom: 4 }}>
              {vaultName ?? APP_NAME}
            </Typography.Title>
            <Space wrap>
              <span className="home-status">
                <span className="home-status-chip">已解锁</span>
                <span className="home-meta">
                  本地加密存储，{payload?.credentials.length ?? 0} 条凭据
                </span>
              </span>
            </Space>
          </div>
        </header>

        {saveError ? <Alert type="error" showIcon message={saveError.message} /> : null}

        {showBackupReminder ? (
          <Alert
            type="warning"
            showIcon
            message="建议导出加密备份"
            description="当前密码库存在未备份的修改。导出会生成完整的加密备份文件，不会上传任何数据。"
            action={
              <div className="backup-reminder-actions">
                <Button size="small" type="primary" onClick={openTransfer}>
                  去导出
                </Button>
                <Button
                  size="small"
                  className="backup-reminder-dismiss"
                  onClick={dismissBackupReminder}
                >
                  关闭提醒
                </Button>
              </div>
            }
          />
        ) : null}

        <div className="home-toolbar">
          <Input
            allowClear
            size="large"
            className="home-search-input"
            aria-label="搜索凭据"
            placeholder="搜索名称、账号项、网址、分类或标签"
            prefix={<SearchOutlined />}
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />
          <div className="home-filters">
            <Select<CredentialType, FilterOption<CredentialType>>
              allowClear
              aria-label="筛选类型"
              placeholder="全部类型"
              style={{ width: 112 }}
              popupMatchSelectWidth={false}
              value={typeFilter ?? undefined}
              options={CREDENTIAL_TYPES.map((type) => ({
                value: type,
                label: getCredentialTypeLabel(type),
                count: facetCounts.byType[type]
              }))}
              optionRender={(option) => (
                <>
                  {option.label} ({option.data.count})
                </>
              )}
              onChange={(value?: CredentialType) => setTypeFilter(value ?? null)}
            />
            <Select<string, FilterOption<string>>
              allowClear
              aria-label="筛选分类"
              placeholder="全部分类"
              style={{ width: 136 }}
              popupMatchSelectWidth={false}
              value={categoryId ?? undefined}
              options={categories.map((category) => ({
                value: category.id,
                label: category.name,
                count: facetCounts.byCategory[category.id] ?? 0
              }))}
              optionRender={(option) => (
                <>
                  {option.label} ({option.data.count})
                </>
              )}
              onChange={(value?: string) => setFilters({ categoryId: value ?? null })}
            />
            <Select<string[], FilterOption<string>>
              allowClear
              mode="multiple"
              aria-label="筛选标签"
              placeholder="全部标签"
              style={{ width: 152 }}
              popupMatchSelectWidth={false}
              value={tagIds}
              options={tags.map((tag) => ({
                value: tag.id,
                label: tag.name,
                count: facetCounts.byTag[tag.id] ?? 0
              }))}
              optionRender={(option) => (
                <>
                  {option.label} ({option.data.count})
                </>
              )}
              onChange={(values: string[]) => setFilters({ tagIds: values })}
            />
            <div className="home-view-toggle" role="group" aria-label="视图切换">
              <IconButton
                tooltip="网格视图"
                icon={<AppstoreOutlined />}
                active={viewMode === 'grid'}
                onClick={() => setViewMode('grid')}
              />
              <IconButton
                tooltip="列表视图"
                icon={<UnorderedListOutlined />}
                active={viewMode === 'list'}
                onClick={() => setViewMode('list')}
              />
            </div>
            {hasCriteria ? (
              <Button size="large" onClick={handleClearAll}>
                清除全部条件
              </Button>
            ) : null}
          </div>
        </div>

        {!hasCriteria && favoriteCredentials.length > 0 ? (
          <section className="home-section" data-testid="favorite-preview">
            <SectionHeading
              icon={<StarOutlined />}
              title="我的收藏"
              description="常用凭据固定在这里"
            />
            <div className={sectionClassName} style={sectionStyle}>
              {favoriteCredentials.map((credential) => renderCard(credential))}
            </div>
          </section>
        ) : null}

        {!hasCriteria && recentCredentials.length > 0 ? (
          <section className="home-section" data-testid="recent-preview">
            <SectionHeading
              icon={<ClockCircleOutlined />}
              title="最近使用"
              description="快速访问最近使用的凭据"
            />
            <div className={sectionClassName} style={sectionStyle}>
              {recentCredentials.map((credential) => renderCard(credential))}
            </div>
          </section>
        ) : null}

        <section className="home-section" data-testid="all-credentials">
          <SectionHeading
            icon={hasCriteria ? <SearchOutlined /> : <AppstoreOutlined />}
            title={hasCriteria ? '搜索结果' : '全部凭据'}
            description={hasCriteria ? '按当前搜索与筛选条件显示' : '管理所有凭据信息'}
          />
          {allCredentials.length === 0 ? (
            <Card>
              <Empty description="还没有凭据">
                <Button
                  type="primary"
                  className="home-primary-action"
                  icon={<PlusOutlined />}
                  onClick={openCredentialForm}
                >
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
          ) : canVirtualize ? (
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
                  virtualRow.index * columns,
                  (virtualRow.index + 1) * columns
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
                    <div className={sectionClassName} style={sectionStyle}>
                      {rowItems.map(({ credential, matchedItemName }) =>
                        renderCard(credential, matchedItemName)
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div
              ref={gridRef}
              data-testid="credential-grid"
              className={sectionClassName}
              style={sectionStyle}
            >
              {visibleCredentials.map(({ credential, matchedItemName }) =>
                renderCard(credential, matchedItemName)
              )}
            </div>
          )}
        </section>
      </Space>
    </main>
  )
}
