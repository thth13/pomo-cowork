'use client'

import { useEffect, useRef, useState } from 'react'
import useSWR from 'swr'
import { calendarDate } from '@/lib/calendar'
import { getAnonymousId } from '@/lib/anonymousUser'
import { useAuthStore } from '@/store/useAuthStore'

interface TimerStatsData {
  today: string
  minutes: number
  streak: number
  best: number
  added: number
  sessionId: string | null
}

function guestId() {
  try { return getAnonymousId() } catch { return null }
}

export function useTimerStats(paused: boolean) {
  const token = useAuthStore(state => state.token)
  const userId = useAuthStore(state => state.user?.id)
  const [day, setDay] = useState(() => calendarDate(new Date()))
  const [anonymousId, setAnonymousId] = useState(guestId)
  const owner = token ? userId : anonymousId
  const latestSession = useRef<string | null>(null)
  const [dismissed, setDismissed] = useState<string | null>(null)
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  // Keep today's numbers visible while a just-saved session is being counted.
  const key = ['/api/stats/timer', token, owner, timezone, day] as const
  const { data, error, mutate } = useSWR<TimerStatsData>(key, async () => {
    const sessionId = latestSession.current
    const params = new URLSearchParams({ timezone })
    if (!token && owner) params.set('anonymousId', owner)
    if (sessionId) params.set('sessionId', sessionId)
    const response = await fetch(`/api/stats/timer?${params}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      cache: 'no-store', signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) throw new Error('Unable to load timer statistics')
    return { ...await response.json(), sessionId }
  }, { refreshInterval: 60_000, keepPreviousData: false, errorRetryCount: 2 })

  useEffect(() => {
    const syncDay = () => {
      const today = calendarDate(new Date())
      if (today !== day) {
        setDay(today)
        latestSession.current = null
      }
      const guest = token ? null : guestId()
      if (!token) setAnonymousId(guest)
      return today !== day || (!token && guest !== anonymousId)
    }
    const refresh = (event: Event) => {
      const detail = (event as CustomEvent<{ userId?: string; sessionId?: string }>).detail
      if (detail?.userId && detail.userId !== (token ? userId : guestId())) return
      const scopeChanged = syncDay()
      latestSession.current = detail?.sessionId ?? null
      if (!scopeChanged) void mutate().catch(() => {})
    }
    const midnight = new Date()
    midnight.setHours(24, 0, 0, 50)
    const timeout = window.setTimeout(syncDay, midnight.getTime() - Date.now())
    window.addEventListener('session-completed', refresh)
    window.addEventListener('focus', syncDay)
    window.addEventListener('storage', syncDay)
    document.addEventListener('visibilitychange', syncDay)
    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener('session-completed', refresh)
      window.removeEventListener('focus', syncDay)
      window.removeEventListener('storage', syncDay)
      document.removeEventListener('visibilitychange', syncDay)
    }
  }, [anonymousId, day, mutate, token, userId])

  const sessionId = data?.sessionId
  const added = sessionId && sessionId === latestSession.current && dismissed !== sessionId && data?.today === day ? data.added : 0
  useEffect(() => {
    if (paused || !added || !sessionId) return
    let timeout: number
    const schedule = () => {
      window.clearTimeout(timeout)
      if (!document.hidden) timeout = window.setTimeout(() => setDismissed(sessionId), 8000)
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    return () => {
      window.clearTimeout(timeout)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [paused, added, sessionId])

  return { data, added, error }
}
