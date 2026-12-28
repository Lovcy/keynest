import { FileExcelOutlined, FileSearchOutlined, InboxOutlined } from '@ant-design/icons'
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Input,
  message,
  Radio,
  Select,
  Space,
  Steps,
  Table,
  Typography
} from 'antd'
import { useState } from 'react'
import { ERROR_MESSAGES } from '@shared/error-codes'
import {
  IMPORT_SOURCE_RULES,
  type ImportSource as ManagerSource
} from '@shared/import/source-rules'
import { applyOverwrite, detectImportConflicts, mergePayload } from '@shared/merge'
import type {
  ConflictResolution,
  ImportApplyStats,
  ImportConflictReport,
  ImportSiteConflict
} from '@shared/merge'
import type { DecryptImportResult, ExternalImportResult } from '@shared/types/ipc'
import type { VaultPayload } from '@shared/types/vault'
import { useVaultStore } from '../../stores/vault-store'

type ImportStrategy = 'overwrite' | 'merge'
type ImportSource = 'vault' | 'external'

const RESOLUTION_OPTIONS: Array<{ value: ConflictResolution; label: string }> = [
  { value: 'keep-current', label: '保留当前' },
  { value: 'use-import', label: '使用导入' },
  { value: 'keep-both', label: '两者都保留' }
]

const SOURCE_OPTIONS: Array<{ value: ImportSource; label: string }> = [
  { value: 'vault', label: '本应用导出的 .vault' },
  { value: 'external', label: 'CSV 文件（钥匣模板 / 其他密码管理器导出的 CSV）' }
]

/** 第三方来源选择：`auto` 表示按表头自动识别。 */
const MANAGER_SOURCE_OPTIONS: Array<{ value: 'auto' | ManagerSource; label: string }> = [
  { value: 'auto', label: '自动识别' },
  ...IMPORT_SOURCE_RULES.map((rule) => ({ value: rule.source, label: rule.label }))
]

function initialResolutions(report: ImportConflictReport): {
  sites: Record<string, ConflictResolution>
  accounts: Record<string, ConflictResolution>
} {
  const sites = Object.fromEntries(
    report.sites.map((site) => [site.key, 'keep-current' as ConflictResolution])
  )
  const accounts = Object.fromEntries(
    report.sites.flatMap((site) =>
      site.accountConflicts.map((account) => [account.key, 'keep-current' as ConflictResolution])
    )
  )
  return { sites, accounts }
}

function overwriteStats(decrypted: DecryptImportResult): ImportApplyStats {
  return {
    addedCredentials: decrypted.stats.credentials,
    updatedCredentials: 0,
    skippedCredentials: 0,
    addedItems: decrypted.stats.items,
    addedImages: decrypted.stats.images
  }
}

export function ImportPanel() {
  const currentPayload = useVaultStore((state) => state.payload)
  const applyImportedPayload = useVaultStore((state) => state.applyImportedPayload)
  const [source, setSource] = useState<ImportSource>('external')
  const [managerSource, setManagerSource] = useState<'auto' | ManagerSource>('auto')
  const [filePath, setFilePath] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [decrypted, setDecrypted] = useState<DecryptImportResult | null>(null)
  const [external, setExternal] = useState<ExternalImportResult | null>(null)
  const [strategy, setStrategy] = useState<ImportStrategy>('overwrite')
  const [keepCurrentName, setKeepCurrentName] = useState(false)
  const [report, setReport] = useState<ImportConflictReport | null>(null)
  const [siteResolutions, setSiteResolutions] = useState<Record<string, ConflictResolution>>({})
  const [accountResolutions, setAccountResolutions] = useState<Record<string, ConflictResolution>>(
    {}
  )
  const [sameVaultConfirmed, setSameVaultConfirmed] = useState(false)
  const [resultStats, setResultStats] = useState<ImportApplyStats | null>(null)
  const [resultFailures, setResultFailures] = useState<ExternalImportResult['failures']>([])
  const [busy, setBusy] = useState(false)
  const [stage, setStage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** 本次对话框内是否已成功导入过；成功后禁用「应用导入」直到关闭对话框。 */
  const [imported, setImported] = useState(false)
  /** 最近一次导出模板的保存路径，`null` 表示本次打开对话框后还没导出过。 */
  const [templatePath, setTemplatePath] = useState<string | null>(null)

  const exportTemplate = async (): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      message.error('应用接口不可用')
      return
    }
    const result = await window.workbench.vault.exportImportTemplate()
    if (!result.ok) {
      message.error(result.error.message)
      return
    }
    setTemplatePath(result.data.path)
    if (result.data.path) {
      message.success('模板已导出，填写后可在此导入')
    }
  }

  const incomingPayload =
    source === 'vault' ? (decrypted?.payload ?? null) : (external?.payload ?? null)
  const incomingStats = source === 'vault' ? decrypted?.stats : external?.stats
  const failures = external?.failures ?? []
  const imageFailures = external?.imageFailures ?? []
  /** 识别出的来源规则，用于展示来源名称与被丢弃字段说明。 */
  const managerRule =
    source === 'external' && external?.source
      ? (IMPORT_SOURCE_RULES.find((rule) => rule.source === external.source) ?? null)
      : null
  /** 第三方导入只允许合并，覆盖入口只在 .vault 来源出现。 */
  const effectiveStrategy: ImportStrategy = source === 'external' ? 'merge' : strategy
  const showPreview =
    source === 'external' ? (external?.payload.credentials.length ?? 0) > 0 : decrypted !== null

  const sameVault =
    source === 'vault' &&
    Boolean(currentPayload && incomingPayload) &&
    currentPayload?.vault.id === incomingPayload?.vault.id
  const currentStep = resultStats ? 3 : incomingPayload ? 2 : filePath ? 1 : 0

  const resetPreview = (): void => {
    setDecrypted(null)
    setExternal(null)
    setReport(null)
    setSiteResolutions({})
    setAccountResolutions({})
    setSameVaultConfirmed(false)
    setResultStats(null)
    setResultFailures([])
    setError(null)
  }

  const switchSource = (next: ImportSource): void => {
    setSource(next)
    setFilePath(null)
    setPassword('')
    setStrategy('overwrite')
    resetPreview()
  }

  const chooseFile = async (): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }
    setError(null)
    const picked =
      source === 'vault'
        ? await window.workbench.dialog.pickImportFile()
        : await window.workbench.dialog.pickExternalImportFile()
    if (!picked.ok) {
      setError(picked.error.message)
      return
    }
    if (!picked.data) return
    setFilePath(picked.data.path)
    setPassword('')
    resetPreview()
  }

  const decryptPreview = async (): Promise<void> => {
    if (!filePath) {
      setError('请先选择导入文件')
      return
    }
    if (source === 'external') {
      await parseExternalPreview()
      return
    }
    if (password === '') {
      setError('请输入导入文件密码')
      return
    }
    if (!currentPayload) {
      setError('当前密码库未解锁')
      return
    }
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }

    setError(null)
    setResultStats(null)
    setBusy(true)
    setStage('正在解密导入文件…')
    try {
      const result = await window.workbench.vault.decryptImport({ path: filePath, password })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      const next = detectImportConflicts(currentPayload, result.data.payload)
      setDecrypted(result.data)
      setReport(next)
      const resolutions = initialResolutions(next)
      setSiteResolutions(resolutions.sites)
      setAccountResolutions(resolutions.accounts)
      setSameVaultConfirmed(false)
      setPassword('')
    } finally {
      setBusy(false)
      setStage(null)
    }
  }

  const parseExternalPreview = async (): Promise<void> => {
    if (!currentPayload) {
      setError('当前密码库未解锁')
      return
    }
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }

    setError(null)
    setResultStats(null)
    setResultFailures([])
    setBusy(true)
    setStage('正在解析导入文件…')
    try {
      const result = await window.workbench.vault.parseExternalImport({
        path: filePath as string,
        source: managerSource === 'auto' ? undefined : managerSource
      })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setExternal(result.data)
      if (result.data.payload.credentials.length === 0) {
        setError(ERROR_MESSAGES.E_IMPORT_EMPTY)
        setReport(null)
        return
      }
      const next = detectImportConflicts(currentPayload, result.data.payload)
      setReport(next)
      const resolutions = initialResolutions(next)
      setSiteResolutions(resolutions.sites)
      setAccountResolutions(resolutions.accounts)
    } finally {
      setBusy(false)
      setStage(null)
    }
  }

  const applyBatch = (resolution: ConflictResolution): void => {
    if (!report) return
    setSiteResolutions(
      Object.fromEntries(report.sites.map((site) => [site.key, resolution])) as Record<
        string,
        ConflictResolution
      >
    )
    setAccountResolutions(
      Object.fromEntries(
        report.sites.flatMap((site) =>
          site.accountConflicts.map((account) => [account.key, resolution])
        )
      ) as Record<string, ConflictResolution>
    )
  }

  const handleApply = async (): Promise<void> => {
    if (!currentPayload || !incomingPayload) {
      setError('请先解析导入文件')
      return
    }
    if (sameVault && effectiveStrategy === 'merge') {
      setError(ERROR_MESSAGES.E_IMPORT_SAME_VAULT)
      return
    }
    if (sameVault && effectiveStrategy === 'overwrite' && !sameVaultConfirmed) {
      setError('这是当前密码库自身的备份，请确认后再覆盖')
      return
    }
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }

    setError(null)
    setResultStats(null)
    setBusy(true)
    setStage('正在创建导入前备份…')
    try {
      const backup = await window.workbench.vault.createSafetyBackup()
      if (!backup.ok) {
        setError(`导入前备份失败，已取消导入：${backup.error.message}`)
        return
      }

      setStage('正在保存导入结果…')
      let finalPayload: VaultPayload
      let stats: ImportApplyStats
      if (effectiveStrategy === 'overwrite') {
        finalPayload = applyOverwrite(currentPayload, incomingPayload, { keepCurrentName })
        stats = overwriteStats(decrypted as DecryptImportResult)
      } else {
        const merged = mergePayload(
          currentPayload,
          incomingPayload,
          {
            strategy: 'merge',
            siteResolutions,
            accountResolutions
          },
          () => crypto.randomUUID()
        )
        finalPayload = merged.payload
        stats = merged.stats
      }

      const saved = await window.workbench.vault.save({ payload: finalPayload })
      if (!saved.ok) {
        setError(saved.error.message)
        return
      }
      applyImportedPayload(finalPayload, saved.data.savedAt)
      setResultStats(stats)
      setResultFailures(failures)
      setImported(true)
    } finally {
      setBusy(false)
      setStage(null)
    }
  }

  const renderSiteConflict = (site: ImportSiteConflict) => (
    <Card
      key={site.key}
      size="small"
      title={`${site.currentName} ↔ ${site.incomingName}`}
      className="transfer-conflict-card"
    >
      <Space direction="vertical" size="small" style={{ width: '100%' }}>
        <Typography.Text type="secondary">
          域名：{site.host || '无'} · 当前账号 {site.currentAccountCount} · 导入账号{' '}
          {site.incomingAccountCount} · 更新时间 {site.updatedAt.slice(0, 10)}
        </Typography.Text>
        <Select
          aria-label={`站点处理：${site.incomingName}`}
          value={siteResolutions[site.key] ?? 'keep-current'}
          options={RESOLUTION_OPTIONS}
          onChange={(value: ConflictResolution) =>
            setSiteResolutions((current) => ({ ...current, [site.key]: value }))
          }
        />
        {site.accountConflicts.length > 0 ? (
          <Space direction="vertical" size="small" style={{ width: '100%' }}>
            {site.accountConflicts.map((account) => (
              <Space key={account.key} wrap>
                <Typography.Text>
                  {account.name}
                  {account.maskedUsername ? ` · ${account.maskedUsername}` : ''}
                </Typography.Text>
                <Select
                  aria-label={`账号处理：${account.name}`}
                  value={accountResolutions[account.key] ?? 'keep-current'}
                  options={RESOLUTION_OPTIONS}
                  onChange={(value: ConflictResolution) =>
                    setAccountResolutions((current) => ({ ...current, [account.key]: value }))
                  }
                />
              </Space>
            ))}
          </Space>
        ) : null}
      </Space>
    </Card>
  )

  const failureColumns = [
    { title: '行号', dataIndex: 'line', key: 'line', width: 96 },
    {
      title: '原因',
      dataIndex: 'reason',
      key: 'reason',
      render: (reason: keyof typeof ERROR_MESSAGES) => ERROR_MESSAGES[reason]
    }
  ]

  return (
    <div className="transfer-panel">
      {/* 分块一：CSV 模板的导出入口。它和下面的导入流程是两件事，各自独立成块。 */}
      <div className="transfer-pane">
        <Space direction="vertical" size="small" style={{ width: '100%' }}>
          <Typography.Text strong>CSV 导入模板</Typography.Text>
          <Typography.Text type="secondary">
            只有表头的空白模板，填写后可回到本页选择「钥匣 CSV 模板」导入。
            列含义：名称、网址、用户名、密码、备注、标签（逗号分隔）、图标（填写与 CSV
            同目录的图片文件名）。
          </Typography.Text>
          <Space wrap>
            <Button icon={<FileExcelOutlined />} onClick={() => void exportTemplate()}>
              导出 CSV 模板
            </Button>
            {templatePath ? (
              <Typography.Text code copyable={{ text: templatePath }}>
                {templatePath}
              </Typography.Text>
            ) : (
              <Typography.Text type="secondary">尚未导出模板</Typography.Text>
            )}
          </Space>
        </Space>
      </div>

      {/* 分块二：导入流程本体。 */}
      <div className="transfer-pane">
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Alert
            type="warning"
            showIcon
            message={source === 'external' ? 'CSV 是明文文件' : '只导入来自可信来源的文件'}
            description={
              source === 'external'
                ? '导入过程不会发起任何网络请求，也不会写入临时文件。文件含明文密码，导入后立即随密码库加密落盘。'
                : '导入过程不会发起任何网络请求，也不会自动上传文件。请确认文件来源可靠。'
            }
          />

          <Radio.Group
            name="import-source"
            value={source}
            onChange={(event) => switchSource(event.target.value as ImportSource)}
          >
            {SOURCE_OPTIONS.map((option) => (
              <Radio key={option.value} value={option.value}>
                {option.label}
              </Radio>
            ))}
          </Radio.Group>

          {source === 'external' ? (
            <Space wrap>
              <Typography.Text type="secondary">来源</Typography.Text>
              <Select
                aria-label="导入来源"
                style={{ width: 220 }}
                value={managerSource}
                options={MANAGER_SOURCE_OPTIONS}
                onChange={(value: 'auto' | ManagerSource) => setManagerSource(value)}
              />
            </Space>
          ) : null}

          <Typography.Text className="transfer-format-note">
            {source === 'external'
              ? '支持钥匣 CSV 模板，以及 Chrome、Edge、Firefox、Bitwarden、1Password、LastPass 与 KeePass 导出的 CSV；来源可自动识别，识别失败时可手动指定。原生 .kdbx / .1pux 需先在原管理器中导出为 CSV。'
              : '支持本应用导出的加密 .vault 文件；导入前会校验格式、版本与密码，并自动创建当前密码库备份。'}
          </Typography.Text>

          <Steps
            size="small"
            className="transfer-steps"
            current={currentStep}
            items={[
              { title: '选择文件' },
              { title: source === 'external' ? '解析预览' : '解密预览' },
              { title: '确认导入' },
              { title: '完成' }
            ]}
          />

          <Space wrap>
            <Button icon={<InboxOutlined />} onClick={() => void chooseFile()}>
              {source === 'external' ? '选择 CSV 文件' : '选择导入文件'}
            </Button>
            {filePath ? (
              <Typography.Text code>{filePath}</Typography.Text>
            ) : (
              <Typography.Text type="secondary">尚未选择导入文件</Typography.Text>
            )}
          </Space>

          <Space wrap>
            {source === 'vault' ? (
              <Input.Password
                aria-label="导入文件密码"
                placeholder="输入导入文件密码"
                style={{ width: 280 }}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            ) : null}
            <Button
              icon={<FileSearchOutlined />}
              loading={busy}
              onClick={() => void decryptPreview()}
            >
              {source === 'external' ? '解析并预览' : '解密并预览'}
            </Button>
          </Space>

          {stage ? <Typography.Text className="transfer-stage">{stage}</Typography.Text> : null}

          {showPreview && incomingPayload && incomingStats ? (
            <Alert
              type="info"
              showIcon
              message={source === 'external' ? '解析结果' : '导入文件摘要'}
              description={
                source === 'external'
                  ? `凭据 ${incomingStats.credentials} 条 · 账号项 ${incomingStats.items} 个 · 失败 ${failures.length} 行`
                  : `凭据 ${incomingStats.credentials} 条 · 账号项 ${incomingStats.items} 个 · 图片 ${incomingStats.images} 张`
              }
            />
          ) : null}

          {source === 'external' && managerRule ? (
            <Alert
              data-testid="import-source-note"
              type="warning"
              showIcon
              message={`识别来源：${managerRule.label}${external?.sourceOverridden ? '（已按手动指定）' : ''}`}
              description={managerRule.droppedFieldsNote}
            />
          ) : null}

          {source === 'external' && failures.length > 0 ? (
            <Table
              data-testid="import-failures"
              size="small"
              rowKey="line"
              pagination={false}
              dataSource={failures}
              columns={failureColumns}
              title={() => `解析失败 ${failures.length} 行`}
            />
          ) : null}

          {source === 'external' && imageFailures.length > 0 ? (
            <Table
              data-testid="import-image-failures"
              size="small"
              rowKey="line"
              pagination={false}
              dataSource={imageFailures}
              columns={failureColumns}
              title={() => `图标未导入 ${imageFailures.length} 行（凭据本身仍会导入）`}
            />
          ) : null}

          {source === 'vault' ? (
            <Radio.Group
              name="import-strategy"
              value={strategy}
              onChange={(event) => {
                setStrategy(event.target.value as ImportStrategy)
                setError(null)
              }}
            >
              <Radio value="overwrite">覆盖当前密码库</Radio>
              <Radio value="merge">合并到当前密码库</Radio>
            </Radio.Group>
          ) : (
            <Alert
              type="info"
              showIcon
              message="第三方导入只合并到当前密码库"
              description="重复的凭据默认保留当前版本，可在下方逐项或批量改为使用导入或两者都保留。"
            />
          )}

          {source === 'vault' && strategy === 'overwrite' ? (
            <Space direction="vertical" size="small" style={{ width: '100%' }}>
              <Checkbox
                checked={keepCurrentName}
                onChange={(event) => setKeepCurrentName(event.target.checked)}
              >
                保留当前密码库名称
              </Checkbox>
              {sameVault ? (
                <Space direction="vertical" size="small" style={{ width: '100%' }}>
                  <Alert
                    data-testid="import-same-vault"
                    type="warning"
                    showIcon
                    message={ERROR_MESSAGES.E_IMPORT_SAME_VAULT}
                  />
                  <Checkbox
                    checked={sameVaultConfirmed}
                    onChange={(event) => setSameVaultConfirmed(event.target.checked)}
                  >
                    我确认这是当前密码库自身的备份，仍要覆盖
                  </Checkbox>
                </Space>
              ) : null}
            </Space>
          ) : null}

          {source === 'vault' && strategy === 'merge' && sameVault ? (
            <Alert
              data-testid="import-same-vault"
              type="error"
              showIcon
              message={ERROR_MESSAGES.E_IMPORT_SAME_VAULT}
            />
          ) : null}

          {effectiveStrategy === 'merge' && report && report.sites.length > 0 ? (
            <Space
              direction="vertical"
              size="small"
              style={{ width: '100%' }}
              data-testid="import-conflicts"
            >
              <Typography.Title level={5} style={{ margin: 0 }}>
                发现 {report.sites.length} 个网站冲突
              </Typography.Title>
              <Space wrap>
                <Button size="small" onClick={() => applyBatch('keep-current')}>
                  全部保留当前
                </Button>
                <Button size="small" onClick={() => applyBatch('use-import')}>
                  全部使用导入
                </Button>
                <Button size="small" onClick={() => applyBatch('keep-both')}>
                  全部两者都保留
                </Button>
              </Space>
              {report.sites.map(renderSiteConflict)}
            </Space>
          ) : null}

          {error ? <Alert type="error" showIcon message={error} /> : null}
          {resultStats ? (
            <Alert
              data-testid="import-result"
              type="success"
              showIcon
              message="导入完成"
              description={`新增 ${resultStats.addedCredentials} 条 · 覆盖 ${resultStats.updatedCredentials} 条 · 跳过 ${resultStats.skippedCredentials} 条 · 失败 ${resultFailures.length} 行 · 新增账号项 ${resultStats.addedItems} 个 · 新增图片 ${resultStats.addedImages} 张`}
            />
          ) : null}

          <Button
            type="primary"
            loading={busy}
            disabled={
              imported ||
              !incomingPayload ||
              incomingPayload.credentials.length === 0 ||
              (sameVault && effectiveStrategy === 'merge')
            }
            onClick={() => void handleApply()}
          >
            {imported ? '本次导入已完成' : '应用导入'}
          </Button>
        </Space>
      </div>
    </div>
  )
}
