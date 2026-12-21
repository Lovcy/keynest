import { Spin } from 'antd'
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSessionStore } from '../stores/session-store'

export function EntryRedirect() {
  const navigate = useNavigate()
  const status = useSessionStore((state) => state.status)
  const startupFallback = useSessionStore((state) => state.startupFallback)

  useEffect(() => {
    if (status === 'welcome') {
      navigate(startupFallback === 'open-vault' ? '/open' : '/welcome', { replace: true })
    } else if (status === 'locked') navigate('/locked', { replace: true })
    else if (status === 'unlocked') navigate('/vault', { replace: true })
  }, [status, startupFallback, navigate])

  return (
    <div className="boot-screen">
      <Spin size="large" tip="正在确定会话状态..." />
    </div>
  )
}
