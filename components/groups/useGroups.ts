'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import useSWR, { mutate as mutateCache } from 'swr'
import { notifyGroupsChanged, useSocket } from '@/hooks/useSocket'
import { useNotifications } from '@/hooks/useNotifications'
import { getAnonymousId, getOrCreateAnonymousId } from '@/lib/anonymousUser'
import { checkInRound, nextChange, opensAt, phaseAt, roundEnd, standing } from '@/lib/groups/schedule'
import type { GroupAction, GroupError, GroupHistory, GroupList, GroupMember, GroupSession, NewGroup } from '@/lib/groups/types'
import { sendMessageToServiceWorker } from '@/lib/serviceWorker'
import { notifyTimerChanged } from '@/lib/timerEvents'
import { useAuthStore } from '@/store/useAuthStore'
import { useConnectionStore } from '@/store/useConnectionStore'
import { useTimerStore } from '@/store/useTimerStore'
import type { GroupCopy } from './copy'

const API = '/api/group-sessions'
type Key = [url: string, owner: string]
type Loaded<T> = T & { offset: number }

export class GroupRequestError extends Error {
  constructor(readonly code: GroupError | 'server') { super(code) }
}

async function request<T extends object>(url: string, body?: object): Promise<Loaded<T>> {
  const { token } = useAuthStore.getState()
  // Looking around must not create a guest; taking part does.
  const guest = token ? null : body ? getOrCreateAnonymousId() : getAnonymousId()
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET', cache: 'no-store', body: body && JSON.stringify(body), signal: AbortSignal.timeout(30_000),
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : guest ? { 'x-anonymous-id': guest } : {}),
    },
  }).catch(() => { throw new GroupRequestError('server') })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new GroupRequestError(data.error ?? 'server')
  return { ...data, offset: data.serverNow - Date.now() }
}

// Several components show the same list, so they share one pending refresh.
const queued = new Map<string, number>()
function refreshSoon(key: Key, delay: number) {
  const id = key.join()
  if (queued.has(id)) return
  queued.set(id, window.setTimeout(() => {
    queued.delete(id)
    void mutateCache(key).catch(() => {})
  }, delay))
}

function useGroupData<T extends object>(url: string | null, plans: (data: T) => GroupSession[], fallback?: Loaded<T>) {
  const owner = useAuthStore(state => state.user?.id ?? 'guest')
  const loading = useAuthStore(state => state.isLoading)
  const connected = useConnectionStore(state => state.isConnected)
  const key: Key | null = url && !loading ? [url, owner] : null
  const swr = useSWR<Loaded<T>, GroupRequestError>(key, () => request<T>(url!), {
    // Signals and the schedule itself cover changes, so a connected page only polls as a safety net.
    refreshInterval: connected ? 120_000 : 30_000, dedupingInterval: 1000, errorRetryCount: 3, fallbackData: fallback,
  })
  const { data } = swr
  const plansRef = useRef(plans)
  plansRef.current = plans

  useEffect(() => {
    if (!url || loading) return
    const update = () => {
      // Everyone hears the signal at once. Hidden pages catch up when they are opened.
      if (!document.hidden) refreshSoon([url, owner], Math.random() * 1500)
    }
    window.addEventListener('pomo:groups-changed', update)
    return () => window.removeEventListener('pomo:groups-changed', update)
  }, [url, owner, loading])

  useEffect(() => {
    if (!data || !url || loading) return
    const now = Date.now() + data.offset
    const next = Math.min(...plansRef.current(data).map(session => nextChange(session.plan, now) ?? Infinity))
    if (!Number.isFinite(next)) return
    const timer = window.setTimeout(() => refreshSoon([url, owner], 300 + Math.random() * 1500), Math.min(next - now, 2 ** 31 - 1))
    return () => window.clearTimeout(timer)
  }, [data, url, owner, loading])

  return swr
}

const listed = (data: GroupList) => data.sessions
export function useGroupList(room: string | null = null, enabled = true) {
  return useGroupData<GroupList>(enabled ? API + (room ? `?room=${encodeURIComponent(room)}` : '') : null, listed)
}

type Single = { session: GroupSession; serverNow: number }
const single = (data: Single) => [data.session]
export function useGroup(id: string, initial: Single | null) {
  const [fallback] = useState(() => initial ? { ...initial, offset: initial.serverNow - Date.now() } : undefined)
  const { data, error, mutate } = useGroupData<Single>(`${API}/${encodeURIComponent(id)}`, single, fallback)
  // The page starts with what everyone may see. Who is looking is known only after the first request.
  return { data, error, mutate, fresh: data !== undefined && data !== fallback }
}

/** What this person has done in groups so far. Refreshed with every other group request. */
export function useGroupHistory() {
  const owner = useAuthStore(state => state.user?.id ?? 'guest')
  const loading = useAuthStore(state => state.isLoading)
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  const swr = useSWR<{ history: GroupHistory }, GroupRequestError>(
    loading ? null : [`${API}/history?timezone=${encodeURIComponent(timezone)}`, owner],
    ([url]: Key) => request<{ history: GroupHistory }>(url), { errorRetryCount: 2 },
  )
  const { mutate } = swr
  useEffect(() => {
    const update = () => void mutate().catch(() => {})
    window.addEventListener('session-completed', update)
    return () => window.removeEventListener('session-completed', update)
  }, [mutate])
  return { history: swr.data?.history, error: swr.error, retry: () => void mutate().catch(() => {}) }
}

export const me = (session: GroupSession): GroupMember | undefined => session.members.find(member => member.me)

/** Once a session runs, people who closed Pomo are no longer shown as being there. */
export function usePresence() {
  const connected = useConnectionStore(state => state.isConnected)
  const online = useConnectionStore(state => state.onlineUserIds)
  // Nothing is known without a connection, nor about guests, whose IDs never leave the server.
  const known = connected && Object.keys(online).length > 0
  const isAway = (member: GroupMember) => known && !member.me && !!member.userId && !online[member.userId]
  return {
    isAway,
    present: ({ plan, members }: GroupSession, now: number) => members.filter(member =>
      ['waiting', 'in', 'finished'].includes(standing(plan, member, now)) && !(now >= plan.startsAt && isAway(member))),
  }
}

// The room stays open across a reload of this tab, and the session's own page can lead into it.
const ROOM_KEY = 'pomo:groups:room'
export function rememberRoom(id: string | null) {
  try {
    if (id) sessionStorage.setItem(ROOM_KEY, id)
    else sessionStorage.removeItem(ROOM_KEY)
  } catch { /* Keep it until the page is left. */ }
}
export function useRoom(): [string | null, (id: string | null) => void] {
  const [room, setRoom] = useState<string | null>(null)
  useEffect(() => {
    try { setRoom(sessionStorage.getItem(ROOM_KEY)) } catch { /* Start with the personal timer. */ }
  }, [])
  return [room, useCallback((id: string | null) => { rememberRoom(id); setRoom(id) }, [])]
}

const refreshAll = () => mutateCache((key: unknown) => Array.isArray(key) && typeof key[0] === 'string' && key[0].startsWith(API))

export async function planGroup(body: NewGroup) {
  const { session } = await request<Single>(API, body)
  notifyGroupsChanged()
  void refreshAll().catch(() => {})
  return session
}

/** After a check-in the server has already stopped and saved the personal timer. */
export function useHandover() {
  const { emitSessionEnd } = useSocket()
  return useCallback((session: GroupSession) => {
    const timer = useTimerStore.getState()
    if (!me(session)?.round || !timer.currentSession) return
    const { id, userId, type } = timer.currentSession
    emitSessionEnd(id, 'reset')
    sendMessageToServiceWorker({ type: 'STOP_TIMER' })
    timer.cancelSession()
    notifyTimerChanged(userId)
    if (type === 'TIME_TRACKING') announceProgress()
  }, [emitSessionEnd])
}

/** Sends one action at a time and applies the reply everywhere the session is shown. */
export function useGroupAction() {
  const handOver = useHandover()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<GroupError | 'server'>()
  const pending = useRef(false)
  const act = useCallback(async (session: GroupSession, action: GroupAction) => {
    if (pending.current) return false
    pending.current = true
    setSaving(true)
    setError(undefined)
    try {
      const reply = await request<{ session: GroupSession | null; serverNow: number }>(`${API}/${encodeURIComponent(session.id)}`, action)
      if (reply.session && action.action !== 'task') handOver(reply.session)
      if (action.action === 'leave') announceProgress()
      notifyGroupsChanged()
      await refreshAll().catch(() => {})
      return true
    } catch (problem) {
      setError(problem instanceof GroupRequestError ? problem.code : 'server')
      void refreshAll().catch(() => {})
      return false
    } finally {
      pending.current = false
      setSaving(false)
    }
  }, [handOver])
  return { act, saving, error }
}

function announceProgress() {
  const userId = useAuthStore.getState().user?.id ?? getAnonymousId()
  window.dispatchEvent(new CustomEvent('session-completed', { detail: { userId } }))
  void useAuthStore.getState().checkAuth()
}

export function useNow(offset: number) {
  const [now, setNow] = useState(() => Date.now() + offset)
  useEffect(() => {
    let timer: number
    const tick = () => {
      window.clearTimeout(timer)
      const stamp = Date.now() + offset
      setNow(stamp)
      timer = window.setTimeout(tick, 1000 - stamp % 1000 + 5)
    }
    tick()
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [offset])
  return now
}

/** Sound and system notifications for a member, and fresh statistics after each saved round. */
export function useGroupAlerts(session: GroupSession | undefined, now: number, t: GroupCopy) {
  const settings = useAuthStore(state => state.user?.settings)
  const { playSound, showNotification } = useNotifications(
    settings?.notificationsEnabled ?? true, settings?.soundEnabled ?? true, settings?.soundVolume ?? 0.5, settings?.startSound, settings?.stopSound,
  )
  const member = session && me(session)
  const taking = member && ['waiting', 'in', 'finished'].includes(standing(session.plan, member, now))
  const phase = session && phaseAt(session.plan, now)
  const moment = !taking || !phase || now < opensAt(session.plan, member.first) ? 'idle'
    : phase.phase === 'waiting' ? 'door' : `${phase.phase}-${phase.round}`
  const due = !!member && !!session && checkInRound(session.plan, member, now) !== null
  const dueRef = useRef(due)
  dueRef.current = due
  const last = useRef<{ id?: string; moment: string }>({ moment: 'idle' })
  useEffect(() => {
    const previous = last.current
    last.current = { id: session?.id, moment }
    // Opening a page in the middle of a session is not a change.
    if (previous.id !== session?.id || previous.moment === moment || moment === 'idle') return
    const [kind] = moment.split('-')
    playSound(kind === 'door' || kind === 'focus' ? 'start' : 'end')
    if (document.hidden) showNotification(t.session, { door: t.notifyDoor, focus: dueRef.current ? t.notifyCheck : t.notifyFocus, break: t.notifyRest, complete: t.notifyComplete }[kind] ?? '')
  }, [session?.id, moment, playSound, showNotification, t])

  const saved = member && session ? Array.from({ length: member.round }, (_, index) => index + 1)
    .filter(round => round >= member.first && roundEnd(session.plan, round) <= now).length : 0
  const lastSaved = useRef<{ id?: string; saved: number }>({ saved: 0 })
  useEffect(() => {
    const previous = lastSaved.current
    lastSaved.current = { id: session?.id, saved }
    if (previous.id !== session?.id || saved <= previous.saved) return
    // The round is saved with the refresh that follows the end of a phase.
    const timer = window.setTimeout(announceProgress, 3500)
    return () => window.clearTimeout(timer)
  }, [session?.id, saved])
}

// Other pages do not load group sessions. They read what they need to call a member back from here.
const REMINDER_KEY = 'pomo:group-reminder:v1'
export type Reminder = Pick<GroupSession, 'id' | 'plan'> & { member: Pick<GroupMember, 'first' | 'round' | 'entered' | 'left'>; owner: string; offset: number }

/** `all`: the sessions are the complete list, so a reminder that is not among them is outdated. */
export function useStoredReminder(sessions: GroupSession[] | undefined, offset: number, all: boolean) {
  const owner = useAuthStore(state => state.user?.id ?? 'guest')
  useEffect(() => {
    if (!sessions) return
    const now = Date.now() + offset
    const session = sessions.find(item => {
      const member = me(item)
      return member && standing(item.plan, member, now) === 'waiting'
    })
    try {
      if (!session) {
        const saved: Reminder | null = JSON.parse(localStorage.getItem(REMINDER_KEY) ?? 'null')
        if (all || sessions.some(item => item.id === saved?.id)) localStorage.removeItem(REMINDER_KEY)
        return
      }
      const { first, round, entered, left } = me(session)!
      const reminder: Reminder = { id: session.id, plan: session.plan, member: { first, round, entered, left }, owner, offset }
      localStorage.setItem(REMINDER_KEY, JSON.stringify(reminder))
    } catch { /* Without storage, only pages with group sessions remind. */ }
  }, [sessions, offset, owner, all])
}

/** The round that is waiting for this person's check-in, on pages without group sessions. */
export function dueReminder(owner: string) {
  try {
    const reminder: Reminder | null = JSON.parse(localStorage.getItem(REMINDER_KEY) ?? 'null')
    if (!reminder || reminder.owner !== owner) return null
    const round = checkInRound(reminder.plan, reminder.member, Date.now() + reminder.offset)
    return round === null ? null : { id: reminder.id, round }
  } catch {
    return null
  }
}

/** IDs a person has put away in this browser. Only recent ones matter. */
export function useStoredIds(key: string): [string[], (id: string) => void] {
  const [ids, setIds] = useState<string[]>([])
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
      if (Array.isArray(saved)) setIds(saved.filter(id => typeof id === 'string'))
    } catch { /* Start with nothing hidden. */ }
  }, [key])
  const add = useCallback((id: string) => setIds(current => {
    const next = [...current.filter(item => item !== id), id].slice(-10)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* Keep it for this visit. */ }
    return next
  }), [key])
  return [ids, add]
}
