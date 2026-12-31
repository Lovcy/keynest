import { createBackup } from './backups'

/** 保存后延迟多久生成自动备份。 */
export const AUTO_BACKUP_DELAY_MS = 5 * 60 * 1000

export interface AutoBackupSchedulerOptions {
  /**
   * 定时器触发时是否仍应生成备份：调用方在此检查自动备份开关、会话是否解锁
   * 以及当前密码库路径是否仍是调度时的那一个。
   */
  canRun: (vaultPath: string) => boolean
  /** 延迟时长，默认 5 分钟；测试可注入更短的值。 */
  delayMs?: number
}

/** 已排队、尚未触发的自动备份。 */
export interface AutoBackupSchedule {
  /** 排队时对应的密码库路径。 */
  vaultPath: string
  /** 定时器触发时间（epoch 毫秒）。 */
  fireAt: number
}

/**
 * 自动备份调度器：每次保存后重置 5 分钟定时器，触发时生成一份备份。
 *
 * 备份不写回 payload，因此不会形成「备份 → 保存 → 再备份」的循环。
 */
export class AutoBackupScheduler {
  private timer: ReturnType<typeof setTimeout> | null = null
  private vaultPath: string | null = null
  private fireAt: number | null = null
  /** 保存后延迟多久触发；只读，供界面展示触发规则。 */
  readonly delayMs: number

  constructor(private readonly options: AutoBackupSchedulerOptions) {
    this.delayMs = options.delayMs ?? AUTO_BACKUP_DELAY_MS
  }

  schedule(vaultPath: string): void {
    this.cancel()
    this.vaultPath = vaultPath
    this.fireAt = Date.now() + this.delayMs
    this.timer = setTimeout(() => {
      this.timer = null
      this.fireAt = null
      const scheduledPath = this.vaultPath
      if (!scheduledPath || !this.options.canRun(scheduledPath)) return
      void createBackup(scheduledPath).catch(() => undefined)
    }, this.delayMs)
  }

  /** 当前已排队、尚未触发的备份；没有排队时返回 null。 */
  getSchedule(): AutoBackupSchedule | null {
    if (this.timer === null || this.vaultPath === null || this.fireAt === null) return null
    return { vaultPath: this.vaultPath, fireAt: this.fireAt }
  }

  cancel(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.vaultPath = null
    this.fireAt = null
  }

  dispose(): void {
    this.cancel()
  }
}
