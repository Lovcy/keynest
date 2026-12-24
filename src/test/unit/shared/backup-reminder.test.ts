import { describe, expect, it } from 'vitest'
import { getBackupStatus, shouldShowBackupReminder } from '@shared/backup-reminder'
import { BACKUP_REMINDER_INTERVAL_MS } from '@shared/constants'
import type { VaultPayload } from '@shared/types/vault'

const EXPORTED_AT = '2026-12-01T00:00:00.000Z'
const NOW = Date.parse('2026-12-19T00:00:00.000Z')

function payload(updatedAt: string, lastExportedAt: string | null): VaultPayload {
  return {
    trash: [],
    schemaVersion: 4,
    vault: {
      id: '0f6c2c3e-8a1b-4c9e-9f7a-2b1d3e4f5a6b',
      name: '提醒测试库',
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt,
      revision: 1,
      lastExportedAt,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    categories: [],
    tags: [],
    images: {},
    credentials: []
  }
}

describe('getBackupStatus', () => {
  it('从未导出视为存在未备份修改', () => {
    expect(getBackupStatus(payload('2026-12-18T00:00:00.000Z', null))).toEqual({
      lastExportedAt: null,
      updatedAt: '2026-12-18T00:00:00.000Z',
      hasUnbackedChanges: true
    })
  })

  it('导出后未修改不标记未备份', () => {
    expect(getBackupStatus(payload(EXPORTED_AT, EXPORTED_AT)).hasUnbackedChanges).toBe(false)
    expect(
      getBackupStatus(payload('2026-11-30T00:00:00.000Z', EXPORTED_AT)).hasUnbackedChanges
    ).toBe(false)
  })

  it('导出后再次修改重新标记', () => {
    expect(
      getBackupStatus(payload('2026-12-02T00:00:00.000Z', EXPORTED_AT)).hasUnbackedChanges
    ).toBe(true)
  })
})

describe('shouldShowBackupReminder', () => {
  it('从未导出且开启提醒时显示', () => {
    expect(
      shouldShowBackupReminder({
        payload: payload('2026-12-18T00:00:00.000Z', null),
        enabled: true,
        now: NOW,
        dismissed: false
      })
    ).toBe(true)
  })

  it('7 天内已导出不显示，超过 7 天才显示', () => {
    const updatedAt = '2026-12-19T00:00:00.000Z'
    expect(
      shouldShowBackupReminder({
        payload: payload(updatedAt, '2026-12-18T00:00:00.000Z'),
        enabled: true,
        now: NOW,
        dismissed: false
      })
    ).toBe(false)

    const exactlySevenDays = new Date(NOW - BACKUP_REMINDER_INTERVAL_MS).toISOString()
    expect(
      shouldShowBackupReminder({
        payload: payload(updatedAt, exactlySevenDays),
        enabled: true,
        now: NOW,
        dismissed: false
      })
    ).toBe(false)

    expect(
      shouldShowBackupReminder({
        payload: payload(updatedAt, EXPORTED_AT),
        enabled: true,
        now: NOW,
        dismissed: false
      })
    ).toBe(true)
  })

  it('已备份、开关关闭或本次已关闭时不显示', () => {
    const recent = payload('2026-12-18T00:00:00.000Z', '2026-12-18T00:00:00.000Z')
    expect(
      shouldShowBackupReminder({ payload: recent, enabled: true, now: NOW, dismissed: false })
    ).toBe(false)
    expect(
      shouldShowBackupReminder({
        payload: payload('2026-12-18T00:00:00.000Z', null),
        enabled: false,
        now: NOW,
        dismissed: false
      })
    ).toBe(false)
    expect(
      shouldShowBackupReminder({
        payload: payload('2026-12-18T00:00:00.000Z', null),
        enabled: true,
        now: NOW,
        dismissed: true
      })
    ).toBe(false)
  })

  it('导出时间无法解析时按从未导出处理', () => {
    expect(
      shouldShowBackupReminder({
        payload: payload('2026-12-18T00:00:00.000Z', 'not-a-date'),
        enabled: true,
        now: NOW,
        dismissed: false
      })
    ).toBe(true)
  })
})
