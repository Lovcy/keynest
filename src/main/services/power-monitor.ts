import type { SessionService } from './session'

export interface PowerMonitorLike {
  on(event: 'suspend' | 'lock-screen', listener: () => void): unknown
}

/** 系统休眠/锁屏时立即锁定，不等待保存握手。 */
export function registerPowerLock(powerMonitor: PowerMonitorLike, session: SessionService): void {
  const lock = (reason: string): void => {
    void session.lock(reason)
  }
  powerMonitor.on('suspend', () => lock('suspend'))
  powerMonitor.on('lock-screen', () => lock('lock-screen'))
}
