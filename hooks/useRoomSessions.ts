import { useEffect, useReducer } from 'react'
import useSWR from 'swr'
import { useAuthStore } from '@/store/useAuthStore'
import { useFocusPreferencesStore } from '@/store/useFocusPreferencesStore'
import type { PublicPair } from '@/lib/friends/types'
import { useRoomStore } from '@/store/useRoomStore'
import { useTimerStore } from '@/store/useTimerStore'
import { SessionStatus } from '@/types'

export const activePairsUrl = '/api/friends/active'

async function fetchPairs(url: string) {
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) throw new Error('Could not load active pairs')
  const { pairs, serverNow }: { pairs: PublicPair[]; serverNow: number } = await response.json()
  const offset = serverNow - Date.now()
  return pairs.map(pair => ({ ...pair, start: pair.start - offset, end: pair.end - offset }))
}

export function useActivePairs(enabled: boolean, now: number) {
  const { data, error, mutate } = useSWR(enabled ? activePairsUrl : null, fetchPairs, { refreshInterval: 10000 })
  return { pairs: data?.filter(pair => pair.end > now), error, refreshPairs: mutate }
}

export function useRoomSessions() {
  const offline = useFocusPreferencesStore(state => state.offline)
  const roomId = useRoomStore(state => state.currentRoomId)
  const viewerId = useAuthStore(state => state.user?.id)
  const personalId = useTimerStore(state => state.currentSession?.id)
  const sessions = useTimerStore(state => state.activeSessions)
  const [, refresh] = useReducer(value => value + 1, 0)
  const now = Date.now()
  const { pairs = [] } = useActivePairs(!offline, now)
  let nextExpiry = Infinity

  const paired = new Set<string>()
  for (const pair of pairs) {
    nextExpiry = Math.min(nextExpiry, pair.end)
    for (const member of pair.members) paired.add(member.id)
  }
  const visible = sessions.filter(session => {
    if (paired.has(session.userId)) return false
    // A delayed socket snapshot can outlive the timer it advertised.
    if (session.userId === viewerId && session.id !== personalId) return false
    if ((session.roomId ?? null) !== roomId) return false

    const duration = (session.duration || 25) * 60
    const start = Date.parse(session.startedAt)
    if (session.status === SessionStatus.PAUSED || !Number.isFinite(start)) {
      return (session.timeRemaining ?? duration) > 0
    }

    const expiry = start + duration * 1000
    if (expiry <= now) return false
    nextExpiry = Math.min(nextExpiry, expiry)
    return true
  })

  useEffect(() => {
    if (!Number.isFinite(nextExpiry)) return
    const timeout = window.setTimeout(refresh, Math.max(0, nextExpiry - Date.now()))
    return () => window.clearTimeout(timeout)
  }, [nextExpiry])

  return { sessions: visible, pairs }
}
