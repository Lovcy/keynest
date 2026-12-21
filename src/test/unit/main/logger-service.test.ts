import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  LOG_MAX_HISTORY_FILES,
  LoggerService,
  type LogEventInput
} from '../../../main/services/logger'

const FIXED_TIME = Date.UTC(2026, 11, 19, 8, 0, 0)
let directory: string

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'password-workbench-logger-'))
})

afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true })
})

function createLogger(maxFileBytes?: number): LoggerService {
  return new LoggerService({
    filePath: join(directory, 'logs', 'app.log'),
    now: () => FIXED_TIME,
    ...(maxFileBytes ? { maxFileBytes } : {})
  })
}

describe('日志文件写入', () => {
  it('写入脱敏后的 JSON 行并创建日志目录', async () => {
    const logger = createLogger()
    logger.info('app.started', { version: '0.2.0', platform: 'win32' })
    logger.record({
      event: 'vault.saved',
      counts: { items: 2 },
      password: 'hunter2',
      username: 'alice'
    } as unknown as LogEventInput)
    await logger.flush()

    const content = await fs.readFile(join(directory, 'logs', 'app.log'), 'utf8')
    const lines = content
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as Record<string, unknown>)

    expect(lines).toHaveLength(2)
    expect(lines[0]).toMatchObject({
      time: '2026-12-19T08:00:00.000Z',
      level: 'info',
      event: 'app.started',
      version: '0.2.0',
      platform: 'win32'
    })
    expect(lines[1]).toMatchObject({ event: 'vault.saved', counts: { items: 2 } })
    expect(content).not.toContain('hunter2')
    expect(content).not.toContain('alice')
    expect(logger.getStats()).toEqual({ written: 2, dropped: 0, failures: 0 })
  })

  it('达到大小上限后轮转并最多保留三份历史日志', async () => {
    const logger = createLogger(400)
    for (let index = 0; index < 40; index += 1) {
      logger.info('benchmark.event', { counts: { index } })
    }
    await logger.flush()

    const entries = await fs.readdir(join(directory, 'logs'))
    const currentSize = (await fs.stat(join(directory, 'logs', 'app.log'))).size
    const history = entries.filter((name) => /^app\.log\.\d+$/.test(name))

    expect(currentSize).toBeLessThan(400)
    expect(history.sort()).toEqual(['app.log.1', 'app.log.2', 'app.log.3'])
    expect(entries).not.toContain(`app.log.${LOG_MAX_HISTORY_FILES + 1}`)

    const current = await fs.readFile(join(directory, 'logs', 'app.log'), 'utf8')
    expect(
      current
        .trim()
        .split('\n')
        .every((line) => JSON.parse(line).event === 'benchmark.event')
    ).toBe(true)
  })

  it('并发记录按调用顺序串行写入', async () => {
    const logger = createLogger()
    for (let index = 0; index < 50; index += 1) {
      logger.info('queue.event', { counts: { index } })
    }
    await logger.flush()

    const content = await fs.readFile(join(directory, 'logs', 'app.log'), 'utf8')
    const indexes = content
      .trim()
      .split('\n')
      .map((line) => (JSON.parse(line) as { counts: { index: number } }).counts.index)

    expect(indexes).toEqual(Array.from({ length: 50 }, (_, index) => index))
    expect(logger.getStats().written).toBe(50)
  })

  it('目录不可写时静默降级且不抛出', async () => {
    const blocked = join(directory, 'blocked')
    await fs.writeFile(blocked, 'not a directory')
    const logger = new LoggerService({
      filePath: join(blocked, 'logs', 'app.log'),
      now: () => FIXED_TIME
    })

    expect(() => logger.info('app.started')).not.toThrow()
    await expect(logger.flush()).resolves.toBeUndefined()
    expect(logger.getStats()).toMatchObject({ written: 0 })
    expect(logger.getStats().failures).toBeGreaterThan(0)
  })

  it('非法事件被丢弃且不创建日志文件', async () => {
    const logger = createLogger()
    logger.record({ event: 'contains space' })
    await logger.flush()

    expect(logger.getStats()).toEqual({ written: 0, dropped: 1, failures: 0 })
    await expect(fs.stat(join(directory, 'logs', 'app.log'))).rejects.toMatchObject({
      code: 'ENOENT'
    })
  })
})
