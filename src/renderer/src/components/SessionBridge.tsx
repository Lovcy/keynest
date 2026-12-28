import { Spin } from 'antd'
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { APP_NAME, SESSION_TOUCH_THROTTLE_MS } from '@shared/constants'
import { ERROR_MESSAGES } from '@shared/error-codes'
import type { SessionSnapshot } from '@shared/types/ipc'
import { useSessionStore } from '../stores/session-store'
import { useSettingsStore } from '../stores/settings-store'
import { useUiStore } from '../stores/ui-store'
import { flushVaultSave, useVaultStore } from '../stores/vault-store'
import { installBrowserSaveHandler } from '../services/browser-save'

interface SessionBridgeProps {
  children: ReactNode
}

let bootstrapPromise: Promise<void> | null = null

export function resetSessionBridgeBootstrapForTests(): void {
  bootstrapPromise = null
}

async function bootstrapSession(): Promise<void> {
  if (typeof window === 'undefined' || !window.workbench) {
    useSessionStore.getState().applySnapshot({
      status: 'welcome',
      filePath: null,
      vaultName: null
    })
    useSessionStore.getState().setError('应用接口不可用')
    useSessionStore.getState().setBootstrapped(true)
    useUiStore.getState().resetFilters()
    return
  }

  await useSettingsStore.getState().load()

  let snapshot: SessionSnapshot = {
    status: 'welcome',
    filePath: null,
    vaultName: null
  }
  let startupError: string | null = null
  let startupFallback: 'open-vault' | null = null

  const result = await window.workbench.vault.getSession()
  if (result.ok) {
    snapshot = result.data
    if (snapshot.status === 'unlocked') {
      const locked = await window.workbench.vault.lock({ reason: 'renderer-reload' })
      if (locked.ok) {
        snapshot = { ...snapshot, status: 'locked' }
      } else {
        await window.workbench.vault.close()
        snapshot = { status: 'welcome', filePath: null, vaultName: null }
      }
    }
  } else {
    startupError = result.error.message
  }

  if (snapshot.status === 'welcome') {
    const settings = useSettingsStore.getState().settings
    if (settings.openLastVaultOnStart && settings.lastVaultPath) {
      const opened = await window.workbench.vault.open({ path: settings.lastVaultPath })
      if (opened.ok) {
        snapshot = { status: 'locked', filePath: opened.data.filePath, vaultName: null }
      } else {
        startupError = '无法打开上次密码库，请重新选择密码库文件'
        startupFallback = 'open-vault'
      }
    }
  }

  useSessionStore.getState().applySnapshot(snapshot)
  useSessionStore.getState().setStartupFallback(startupFallback)
  if (startupError) useSessionStore.getState().setError(startupError)
  if (snapshot.status !== 'unlocked') {
    useVaultStore.getState().clear()
    useUiStore.getState().resetFilters()
  }
  useSessionStore.getState().setBootstrapped(true)
}

export function SessionBridge({ children }: SessionBridgeProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const navigateRef = useRef(navigate)
  const bootstrapped = useSessionStore((state) => state.bootstrapped)
  const status = useSessionStore((state) => state.status)

  useEffect(() => {
    navigateRef.current = navigate
  }, [navigate])

  useEffect(() => {
    // 锁定态只允许停留在锁定页、解锁页与密码库管理页；其余路径一律回到锁定页。
    if (
      status === 'locked' &&
      location.pathname !== '/locked' &&
      location.pathname !== '/open' &&
      location.pathname !== '/vaults'
    ) {
      navigateRef.current('/locked', { replace: true })
    }
  }, [status, location.pathname])

  useEffect(() => {
    let disposed = false
    const cleanups: Array<() => void> = []

    const onActivity = (): void => {
      if (typeof window === 'undefined' || !window.workbench) return
      const now = Date.now()
      if (now - lastTouchAt < SESSION_TOUCH_THROTTLE_MS) return
      lastTouchAt = now
      void window.workbench.session.touch()
    }
    let lastTouchAt = 0

    const setup = async (): Promise<void> => {
      if (!bootstrapPromise) bootstrapPromise = bootstrapSession()
      await bootstrapPromise
      if (disposed || typeof window === 'undefined' || !window.workbench) return

      cleanups.push(
        window.workbench.events.onLocked((event) => {
          useVaultStore.getState().clear()
          useUiStore.getState().resetFilters()
          useSessionStore.getState().markLocked(event.reason)
          navigateRef.current('/locked', { replace: true })
        }),
        window.workbench.events.onLockPending(() => {
          void flushVaultSave().finally(() => {
            void window.workbench.vault.lock({ reason: 'idle' })
          })
        }),
        window.workbench.events.onSaveError((event) => {
          useVaultStore.getState().setSaveError(event.code, ERROR_MESSAGES[event.code])
        }),
        installBrowserSaveHandler()
      )

      const activityEvents = ['pointerdown', 'keydown', 'scroll', 'input'] as const
      for (const eventName of activityEvents) {
        window.addEventListener(eventName, onActivity, { capture: true, passive: true })
        cleanups.push(() => window.removeEventListener(eventName, onActivity, { capture: true }))
      }
    }

    void setup()

    return () => {
      disposed = true
      for (const cleanup of cleanups) cleanup()
    }
  }, [])

  if (!bootstrapped) {
    return (
      <div className="boot-screen">
        <Spin size="large" tip={`正在启动${APP_NAME}...`} />
      </div>
    )
  }

  return <>{children}</>
}
