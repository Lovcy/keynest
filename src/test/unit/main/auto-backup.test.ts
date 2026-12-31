import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listBackups } from '../../../main/services/backups'
import { AutoBackupScheduler } from '../../../main/services/auto-backup'
import { createVaultFile } from '../../../main/services/vault-file'

const FAST_KDF = { n: 16384, r: 8, p: 1 }
const PASSWORD = 'correct horse battery staple'
const DELAY_MS = 30

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitForBackups(vaultPath: string, count: number): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if ((await listBackups(vaultPath)).length >= count) return
    await sleep(20)
  }
  throw new Error(`expected ${count} backups`)
}

let directory: string
let vaultPath: string
let enabled: boolean
let scheduler: AutoBackupScheduler

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'keynest-auto-backup-'))
  vaultPath = join(directory, 'test.vault')
  const created = await createVaultFile({
    path: vaultPath,
    name: '自动备份测试库',
    password: PASSWORD,
    autoLockMinutes: 15,
    appVersion: '0.1.0-test',
    kdf: FAST_KDF
  })
  created.dek.fill(0)

  enabled = true
  scheduler = new AutoBackupScheduler({ canRun: () => enabled, delayMs: DELAY_MS })
})

afterEach(async () => {
  scheduler.dispose()
  await fs.rm(directory, { recursive: true, force: true })
})

describe('AutoBackupScheduler', () => {
  it('默认延迟为 5 分钟', () => {
    const fallback = new AutoBackupScheduler({ canRun: () => true })

    expect(fallback.delayMs).toBe(5 * 60 * 1000)
  })

  it('保存后延迟生成一份备份', async () => {
    scheduler.schedule(vaultPath)

    expect(await listBackups(vaultPath)).toHaveLength(0)
    await waitForBackups(vaultPath, 1)

    expect(await listBackups(vaultPath)).toHaveLength(1)
  })

  it('连续保存只触发一次', async () => {
    scheduler.schedule(vaultPath)
    await sleep(DELAY_MS / 2)
    scheduler.schedule(vaultPath)
    await sleep(DELAY_MS / 2)

    expect(await listBackups(vaultPath)).toHaveLength(0)
    await waitForBackups(vaultPath, 1)

    expect(await listBackups(vaultPath)).toHaveLength(1)
  })

  it('锁定后取消调度，不再生成备份', async () => {
    scheduler.schedule(vaultPath)
    scheduler.cancel()
    await sleep(DELAY_MS * 2)

    expect(await listBackups(vaultPath)).toHaveLength(0)
  })

  it('开关关闭时不生成备份', async () => {
    enabled = false
    scheduler.schedule(vaultPath)
    await sleep(DELAY_MS * 2)

    expect(await listBackups(vaultPath)).toHaveLength(0)
  })

  it('dispose 清除定时器', async () => {
    scheduler.schedule(vaultPath)
    scheduler.dispose()
    await sleep(DELAY_MS * 2)

    expect(await listBackups(vaultPath)).toHaveLength(0)
  })

  it('没有排队时 getSchedule 返回 null', () => {
    expect(scheduler.getSchedule()).toBeNull()
  })

  it('排队后能读到预计触发时间与对应密码库', () => {
    const before = Date.now()
    scheduler.schedule(vaultPath)

    const schedule = scheduler.getSchedule()
    expect(schedule?.vaultPath).toBe(vaultPath)
    expect(schedule?.fireAt).toBeGreaterThanOrEqual(before + DELAY_MS)
    expect(schedule?.fireAt).toBeLessThanOrEqual(Date.now() + DELAY_MS)
  })

  it('连续保存后预计触发时间后移', async () => {
    scheduler.schedule(vaultPath)
    const first = scheduler.getSchedule()

    await sleep(DELAY_MS / 2)
    scheduler.schedule(vaultPath)
    const second = scheduler.getSchedule()

    expect(second?.fireAt).toBeGreaterThan(first?.fireAt ?? 0)
  })

  it('触发后与取消后都不再报告排队', async () => {
    scheduler.schedule(vaultPath)
    await waitForBackups(vaultPath, 1)
    expect(scheduler.getSchedule()).toBeNull()

    scheduler.schedule(vaultPath)
    scheduler.cancel()
    expect(scheduler.getSchedule()).toBeNull()
  })
})
