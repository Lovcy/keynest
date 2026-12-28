import { useVirtualizer } from '@tanstack/react-virtual'
import { Card, Empty, Space, Typography } from 'antd'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  SECURITY_RISK_KINDS,
  auditPayload,
  type SecurityAuditReport,
  type SecurityRisk,
  type SecurityRiskKind
} from '@shared/security-audit'
import { useVaultStore } from '../stores/vault-store'

const RISK_LABELS: Record<SecurityRiskKind, string> = {
  'weak-password': '弱密码',
  'reused-password': '重复密码',
  'stale-password': '长期未更新',
  incomplete: '资料不完整'
}

const RISK_DESCRIPTIONS: Record<SecurityRiskKind, string> = {
  'weak-password': '密码过短，或只由数字/字母组成',
  'reused-password': '同一密码被多个账号项使用',
  'stale-password': '密码已超过 180 天未更新',
  incomplete: '缺少账号项、用户名或密码'
}

const EMPTY_REPORT: SecurityAuditReport = {
  risks: [],
  counts: { 'weak-password': 0, 'reused-password': 0, 'stale-password': 0, incomplete: 0 }
}

type Row =
  { type: 'header'; kind: SecurityRiskKind; count: number } | { type: 'risk'; risk: SecurityRisk }

function buildRows(report: SecurityAuditReport): Row[] {
  const rows: Row[] = []
  for (const kind of SECURITY_RISK_KINDS) {
    const risks = report.risks.filter((risk) => risk.kind === kind)
    if (risks.length === 0) continue
    rows.push({ type: 'header', kind, count: risks.length })
    for (const risk of risks) rows.push({ type: 'risk', risk })
  }
  return rows
}

export function SecurityAuditPage() {
  const navigate = useNavigate()
  const payload = useVaultStore((state) => state.payload)
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(null)

  const report = useMemo(
    () => (payload ? auditPayload(payload, Date.now()) : EMPTY_REPORT),
    [payload]
  )
  const rows = useMemo(() => buildRows(report), [report])

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollElement,
    estimateSize: () => 64,
    overscan: 8,
    initialRect: { width: 1024, height: 768 }
  })
  const canVirtualize = scrollElement !== null && scrollElement.clientHeight > 0

  const renderRow = (row: Row, key: string): JSX.Element => {
    if (row.type === 'header') {
      return (
        <div className="security-group-header" key={key}>
          <Typography.Text strong>{RISK_LABELS[row.kind]}</Typography.Text>
          <Typography.Text type="secondary">{row.count} 项</Typography.Text>
        </div>
      )
    }

    const { risk } = row
    return (
      <button
        type="button"
        className="security-risk-row"
        key={key}
        onClick={() => navigate(`/vault/credentials/${risk.credentialId}`)}
      >
        <span className="security-risk-main">
          <Typography.Text strong>{risk.credentialName}</Typography.Text>
          <Typography.Text type="secondary" className="security-risk-meta">
            {risk.itemName === '' ? '凭据级' : risk.itemName} · {RISK_DESCRIPTIONS[risk.kind]}
          </Typography.Text>
        </span>
        <Typography.Text type="secondary">查看</Typography.Text>
      </button>
    )
  }

  return (
    <main className="home-shell home-page security-page">
      <Space direction="vertical" size="large" style={{ width: '100%' }}>
        <header className="home-header">
          <div>
            <Typography.Title level={2} style={{ marginBottom: 4 }}>
              安全中心
            </Typography.Title>
            <Typography.Text type="secondary">
              检测在本地完成，不会上传任何数据。结果仅供参考，不构成安全结论。
            </Typography.Text>
          </div>
        </header>

        <div className="security-summary">
          {SECURITY_RISK_KINDS.map((kind) => (
            <Card key={kind} size="small" className="security-summary-card">
              <Typography.Text type="secondary">{RISK_LABELS[kind]}</Typography.Text>
              <div className="security-summary-count">{report.counts[kind]}</div>
            </Card>
          ))}
        </div>

        {rows.length === 0 ? (
          <Empty description="未发现风险项" />
        ) : canVirtualize ? (
          <div className="security-list" ref={setScrollElement}>
            <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
              {virtualizer.getVirtualItems().map((virtualRow) => (
                <div
                  key={virtualRow.key}
                  data-index={virtualRow.index}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${virtualRow.start}px)`
                  }}
                >
                  {renderRow(rows[virtualRow.index], String(virtualRow.key))}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="security-list" ref={setScrollElement}>
            {rows.map((row, index) => renderRow(row, `${row.type}-${index}`))}
          </div>
        )}
      </Space>
    </main>
  )
}
