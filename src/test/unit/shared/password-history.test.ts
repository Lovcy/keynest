import { describe, expect, it } from 'vitest'
import {
  PASSWORD_HISTORY_LIMIT,
  appendPasswordHistory,
  restorePasswordHistory,
  shouldRecordPasswordHistory
} from '../../../shared/password-history'
import type { PasswordHistoryEntry } from '../../../shared/types/vault'

const T1 = '2026-12-24T00:00:00.000Z'
const T2 = '2026-12-25T00:00:00.000Z'

function entry(id: string, value: string, changedAt = T1): PasswordHistoryEntry {
  return { id, value, changedAt }
}

function sequenceIds(): () => string {
  let index = 0
  return () => `new-${(index += 1)}`
}

describe('appendPasswordHistory', () => {
  it('空旧值不产生历史条目', () => {
    const entries = [entry('e1', 'old')]
    expect(appendPasswordHistory(entries, '', T2, sequenceIds())).toEqual(entries)
  })

  it('新条目插到最前面，保持时间倒序', () => {
    const entries = [entry('e1', 'older'), entry('e2', 'oldest', T1)]
    const result = appendPasswordHistory(entries, 'newest', T2, () => 'e3')
    expect(result.map((item) => item.value)).toEqual(['newest', 'older', 'oldest'])
    expect(result[0]).toEqual({ id: 'e3', value: 'newest', changedAt: T2 })
  })

  it('相同值也照常记录：历史是变更流水，不去重', () => {
    const entries = [entry('e1', 'same')]
    const result = appendPasswordHistory(entries, 'same', T2, () => 'e2')
    expect(result).toHaveLength(2)
    expect(result.map((item) => item.id)).toEqual(['e2', 'e1'])
  })

  it(`达到 ${PASSWORD_HISTORY_LIMIT} 条后裁掉最旧的一条`, () => {
    const entries = Array.from({ length: PASSWORD_HISTORY_LIMIT }, (_, index) =>
      entry(`e${index}`, `v${index}`)
    )
    const result = appendPasswordHistory(entries, 'newest', T2, () => 'new')
    expect(result).toHaveLength(PASSWORD_HISTORY_LIMIT)
    expect(result[0]?.value).toBe('newest')
    expect(result.some((item) => item.id === 'e9')).toBe(false)
    expect(result.at(-1)?.id).toBe('e8')
  })

  it('不修改入参数组', () => {
    const entries = [entry('e1', 'old')]
    appendPasswordHistory(entries, 'newest', T2, () => 'e2')
    expect(entries).toHaveLength(1)
  })
})

describe('restorePasswordHistory', () => {
  it('恢复不存在的条目返回 null 且不改动数据', () => {
    const entries = [entry('e1', 'old')]
    expect(restorePasswordHistory(entries, 'missing', 'current', T2, sequenceIds())).toBeNull()
    expect(entries).toEqual([entry('e1', 'old')])
  })

  it('恢复后该条移出历史，原当前密码进入历史头部', () => {
    const entries = [entry('e1', 'newest'), entry('e2', 'target'), entry('e3', 'oldest')]
    const result = restorePasswordHistory(entries, 'e2', 'current', T2, () => 'e4')
    expect(result).not.toBeNull()
    expect(result?.currentPassword).toBe('target')
    expect(result?.entries.map((item) => item.value)).toEqual(['current', 'newest', 'oldest'])
    expect(result?.entries[0]).toEqual({ id: 'e4', value: 'current', changedAt: T2 })
  })

  it('恢复空当前密码时不产生空历史条目', () => {
    const entries = [entry('e1', 'newest'), entry('e2', 'target')]
    const result = restorePasswordHistory(entries, 'e2', '', T2, sequenceIds())
    expect(result?.currentPassword).toBe('target')
    expect(result?.entries).toEqual([entry('e1', 'newest')])
  })

  it('恢复后历史仍不超过上限', () => {
    const entries = Array.from({ length: PASSWORD_HISTORY_LIMIT }, (_, index) =>
      entry(`e${index}`, `v${index}`)
    )
    const result = restorePasswordHistory(entries, 'e9', 'current', T2, () => 'new')
    expect(result?.entries).toHaveLength(PASSWORD_HISTORY_LIMIT)
    expect(result?.entries[0]?.value).toBe('current')
    expect(result?.entries.some((item) => item.id === 'e9')).toBe(false)
  })
})

describe('shouldRecordPasswordHistory', () => {
  it('银行卡 PIN 不记录', () => {
    expect(shouldRecordPasswordHistory('001234', '001235', true)).toBe(false)
  })

  it('空旧值不记录', () => {
    expect(shouldRecordPasswordHistory('', 'new', false)).toBe(false)
  })

  it('新旧相同不记录', () => {
    expect(shouldRecordPasswordHistory('same', 'same', false)).toBe(false)
  })

  it('普通凭据改密记录', () => {
    expect(shouldRecordPasswordHistory('old', 'new', false)).toBe(true)
  })
})
