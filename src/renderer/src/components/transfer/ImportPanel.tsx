import { FileSearchOutlined, InboxOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Checkbox, Input, Radio, Select, Space, Steps, Typography } from 'antd'
import { useState } from 'react'
import { ERROR_MESSAGES } from '@shared/error-codes'
import { applyOverwrite, detectImportConflicts, mergePayload } from '@shared/merge'
import type {
  ConflictResolution,
  ImportApplyStats,
  ImportConflictReport,
  ImportSiteConflict
} from '@shared/merge'
import type { DecryptImportResult } from '@shared/types/ipc'
import type { VaultPayload } from '@shared/types/vault'
import { useVaultStore } from '../../stores/vault-store'

type ImportStrategy = 'overwrite' | 'merge'

const RESOLUTION_OPTIONS: Array<{ value: ConflictResolution; label: string }> = [
  { value: 'keep-current', label: '保留当前' },
  { value: 'use-import', label: '使用导入' },
  { value: 'keep-both', label: '两者都保留' }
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
  const [filePath, setFilePath] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [decrypted, setDecrypted] = useState<DecryptImportResult | null>(null)
  const [strategy, setStrategy] = useState<ImportStrategy>('overwrite')
  const [keepCurrentName, setKeepCurrentName] = useState(false)
  const [report, setReport] = useState<ImportConflictReport | null>(null)
  const [siteResolutions, setSiteResolutions] = useState<Record<string, ConflictResolution>>({})
  const [accountResolutions, setAccountResolutions] = useState<Record<string, ConflictResolution>>(
    {}
  )
  const [sameVaultConfirmed, setSameVaultConfirmed] = useState(false)
  const [resultStats, setResultStats] = useState<ImportApplyStats | null>(null)
  const [busy, setBusy] = useState(false)
  const [stage, setStage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const sameVault =
    Boolean(currentPayload && decrypted) && currentPayload?.vault.id === decrypted?.payload.vault.id
  const currentStep = resultStats ? 3 : decrypted ? 2 : filePath ? 1 : 0

  const resetPreview = (): void => {
    setDecrypted(null)
    setReport(null)
    setSiteResolutions({})
    setAccountResolutions({})
    setSameVaultConfirmed(false)
    setResultStats(null)
    setError(null)
  }

  const chooseFile = async (): Promise<void> => {
    if (typeof window === 'undefined' || !window.workbench) {
      setError('应用接口不可用')
      return
    }
    setError(null)
    const result = await window.workbench.dialog.pickImportFile()
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    if (!result.data) return
    setFilePath(result.data.path)
    setPassword('')
    resetPreview()
  }

  const decryptPreview = async (): Promise<void> => {
    if (!filePath) {
      setError('请先选择导入文件')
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
    if (!currentPayload || !decrypted) {
      setError('请先解密导入文件')
      return
    }
    if (sameVault && strategy === 'merge') {
      setError(ERROR_MESSAGES.E_IMPORT_SAME_VAULT)
      return
    }
    if (sameVault && strategy === 'overwrite' && !sameVaultConfirmed) {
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
      if (strategy === 'overwrite') {
        finalPayload = applyOverwrite(currentPayload, decrypted.payload, { keepCurrentName })
        stats = overwriteStats(decrypted)
      } else {
        const merged = mergePayload(
          currentPayload,
          decrypted.payload,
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

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }} className="transfer-panel">
      <Alert
        type="warning"
        showIcon
        message="只导入来自可信来源的文件"
        description="导入过程不会发起任何网络请求，也不会自动上传文件。请确认文件来源可靠。"
      />

      <Typography.Text className="transfer-format-note">
        支持本应用导出的加密 .vault 文件；导入前会校验格式、版本与密码，并自动创建当前密码库备份。
      </Typography.Text>

      <Steps
        size="small"
        className="transfer-steps"
        current={currentStep}
        items={[
          { title: '选择文件' },
          { title: '解密预览' },
          { title: '确认导入' },
          { title: '完成' }
        ]}
      />

      <Space wrap>
        <Button icon={<InboxOutlined />} onClick={() => void chooseFile()}>
          选择导入文件
        </Button>
        {filePath ? (
          <Typography.Text code>{filePath}</Typography.Text>
        ) : (
          <Typography.Text type="secondary">尚未选择导入文件</Typography.Text>
        )}
      </Space>

      <Space wrap>
        <Input.Password
          aria-label="导入文件密码"
          placeholder="输入导入文件密码"
          style={{ width: 280 }}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <Button icon={<FileSearchOutlined />} loading={busy} onClick={() => void decryptPreview()}>
          解密并预览
        </Button>
      </Space>

      {stage ? <Typography.Text className="transfer-stage">{stage}</Typography.Text> : null}

      {decrypted ? (
        <Alert
          type="info"
          showIcon
          message="导入文件摘要"
          description={`凭据 ${decrypted.stats.credentials} 条 · 账号项 ${decrypted.stats.items} 个 · 图片 ${decrypted.stats.images} 张`}
        />
      ) : null}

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

      {strategy === 'overwrite' ? (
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

      {strategy === 'merge' && sameVault ? (
        <Alert
          data-testid="import-same-vault"
          type="error"
          showIcon
          message={ERROR_MESSAGES.E_IMPORT_SAME_VAULT}
        />
      ) : null}

      {strategy === 'merge' && report && report.sites.length > 0 ? (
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
          description={`新增 ${resultStats.addedCredentials} 条 · 覆盖 ${resultStats.updatedCredentials} 条 · 跳过 ${resultStats.skippedCredentials} 条 · 新增账号项 ${resultStats.addedItems} 个 · 新增图片 ${resultStats.addedImages} 张`}
        />
      ) : null}

      <Button
        type="primary"
        loading={busy}
        disabled={!decrypted || (sameVault && strategy === 'merge')}
        onClick={() => void handleApply()}
      >
        应用导入
      </Button>
    </Space>
  )
}
