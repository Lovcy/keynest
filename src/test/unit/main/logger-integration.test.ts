import { EventEmitter } from 'node:events'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  attachSessionErrorLogging,
  LoggerService,
  resolveLogPath
} from '../../../main/services/logger'

let directory: string

beforeEach(async () => {
  directory = await fs.mkdtemp(join(tmpdir(), 'password-workbench-logger-path-'))
})

afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true })
})

describe('日志路径', () => {
  it('安装版写入 userData 下的 logs 目录', () => {
    expect(
      resolveLogPath({ userDataDir: 'C:\\Users\\demo\\AppData\\Roaming\\password-workbench' })
    ).toBe('C:\\Users\\demo\\AppData\\Roaming\\password-workbench\\logs\\app.log')
  })

  it('免安装版优先写入可执行文件旁 data/logs', () => {
    expect(
      resolveLogPath({
        userDataDir: 'C:\\Users\\demo\\AppData\\Roaming\\password-workbench',
        portableDir: 'D:\\Portable\\PasswordWorkbench'
      })
    ).toBe('D:\\Portable\\PasswordWorkbench\\data\\logs\\app.log')
  })
})

describe('会话错误日志', () => {
  it('保存失败只记录固定事件与错误码', async () => {
    const logger = new LoggerService({ filePath: join(directory, 'logs', 'app.log') })
    const events = new EventEmitter()
    attachSessionErrorLogging(events, logger)

    events.emit('save-error', {
      code: 'E_SAVE_FAILED',
      filePath: 'C:\\Users\\demo\\Documents\\private.vault',
      payload: { password: 'hunter2' }
    })
    events.emit('save-error', { code: 'E_FILE_MODIFIED' })
    await logger.flush()

    const content = await fs.readFile(join(directory, 'logs', 'app.log'), 'utf8')
    const entries = content
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))

    expect(entries).toHaveLength(2)
    expect(entries[0]).toMatchObject({
      level: 'error',
      event: 'vault.save.failed',
      code: 'E_SAVE_FAILED'
    })
    expect(entries[1]).toMatchObject({ event: 'vault.save.failed', code: 'E_FILE_MODIFIED' })
    expect(content).not.toContain('hunter2')
    expect(content).not.toContain('private.vault')
    expect(content).not.toContain('demo')
  })
})
