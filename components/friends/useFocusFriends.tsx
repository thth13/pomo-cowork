'use client'

import { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import useSWR, { mutate as refreshCache } from 'swr'
import { activePairsUrl } from '@/hooks/useRoomSessions'
import { useAuthStore } from '@/store/useAuthStore'
import { useTimerActionsStore } from '@/store/useTimerActionsStore'
import { useTimerStore } from '@/store/useTimerStore'
import { notifyFriendsChanged, useSocket } from '@/hooks/useSocket'
import { recordFocusFriendsClick } from '@/lib/workspaceActivityClient'
import { notifyTimerChanged } from '@/lib/timerEvents'
import { sendMessageToServiceWorker } from '@/lib/serviceWorker'
import { type Action, type Draft, type FriendsState, type Send } from '@/lib/friends/types'
import { useI18n } from '../I18nProvider'
import NotificationToast from '../NotificationToast'
import { PixelPortrait, Portrait } from './Portrait'
import { copy, person } from './friends'
import styles from './Entry.module.css'

const FocusFriends = dynamic(() => import('./FocusFriends'), { ssr: false })
const SharedSession = dynamic(() => import('./SharedSession'), { ssr: false })

async function sync(token: string, full: boolean, action?: Action) {
  const response = await fetch('/api/friends' + (full ? '?full' : ''), {
    method: action ? 'POST' : 'GET', cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: action && JSON.stringify(action), signal: AbortSignal.timeout(30000),
  })
  if (!response.ok) throw new Error(response.status === 409 ? 'stale' : 'error')
  const state: FriendsState = await response.json()
  return { ...state, full, offset: state.serverNow - Date.now() }
}

export function useFocusFriends(home: boolean) {
  const { language } = useI18n()
  const t = copy[language]
  const owner = useAuthStore(state => state.user?.isAnonymous ? undefined : state.user?.id)
  const token = useAuthStore(state => state.token)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Draft>()
  const [dismissed, setDismissed] = useState('')
  const [saving, setSaving] = useState(false)
  const [issue, setIssue] = useState<'stale' | 'error' | 'ended'>()
  const pending = useRef(false)
  const closedInvite = useRef<string>()
  const { emitSessionEnd } = useSocket()
  const personal = useTimerStore(state => state.currentSession?.id)
  const busy = useTimerActionsStore(state => state.busy)
  const { data, mutate, error } = useSWR<Awaited<ReturnType<typeof sync>>>(home && token && owner ? ['/api/friends', owner] : null,
    () => sync(token!, open), {
      refreshInterval: state => state?.round?.waiting ? 2000 : state?.round && !state.round.complete ? 5000 : state?.invitation ? 3000 : open ? 7000 : 30000,
      dedupingInterval: 800, refreshWhenHidden: false, errorRetryCount: 2,
    })
  const round = data?.round
  const publicPhase = round && !round.waiting && !round.complete && !round.alone ? round.end : null
  const lastPhase = useRef<number | null>(null)
  useEffect(() => {
    if (lastPhase.current !== publicPhase) void refreshCache(activePairsUrl).catch(() => {})
    lastPhase.current = publicPhase
  }, [publicPhase])
  const invitation = data?.invitation
  const people = data?.people ?? []
  const offset = data?.offset ?? 0
  const previous = useRef<typeof data>()
  const deadline = round?.waiting ? round.readyUntil : round && !round.complete ? round.end : invitation?.expires
  const requests = people.filter(item => item.group === 'requests').length
  const partner = people.find(item => item.id === round?.friendId)
  const recipient = people.find(item => item.id === invitation?.friendId)
  const friend = partner ?? recipient
  const contact = friend && person(friend, true, friend)

  useEffect(() => {
    setOpen(false)
    setDraft(undefined)
    setIssue(undefined)
    previous.current = undefined
    if (!home || !owner) return
    const show = () => {
      const stage = document.getElementById('friends-session')
      if (stage) stage.scrollIntoView({ block: 'center' })
      else setOpen(true)
    }
    const url = new URL(window.location.href)
    if (url.searchParams.has('friends')) {
      show()
      url.searchParams.delete('friends')
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
    }
    window.addEventListener('pomo:open-friends', show)
    return () => window.removeEventListener('pomo:open-friends', show)
  }, [home, owner])

  useEffect(() => {
    if (open && owner) void mutate().catch(() => {})
  }, [open, owner, mutate])

  useEffect(() => {
    if (!home || !owner) return
    let timer: number | undefined
    const update = () => {
      if (timer !== undefined) return
      timer = window.setTimeout(() => {
        timer = undefined
        if (!pending.current) void mutate().catch(() => {})
      }, 150)
    }
    window.addEventListener('pomo:friends-changed', update)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pomo:friends-changed', update)
    }
  }, [home, owner, mutate])

  useEffect(() => {
    if (!deadline) return
    const timer = window.setTimeout(() => void mutate().catch(() => {}), Math.max(100, deadline - Date.now() - offset + 50))
    return () => window.clearTimeout(timer)
  }, [deadline, offset, mutate])

  useEffect(() => {
    if (!data || !owner) return
    if (personal && round?.joinId === personal && !round.waiting) {
      const lastTracker = useTimerStore.getState().currentSession?.type === 'TIME_TRACKING'
      emitSessionEnd(personal, 'reset')
      sendMessageToServiceWorker({ type: 'STOP_TIMER' })
      useTimerStore.getState().cancelSession()
      notifyTimerChanged(owner)
      if (lastTracker) {
        window.dispatchEvent(new CustomEvent('session-completed', { detail: { userId: owner } }))
        void useAuthStore.getState().checkAuth()
      }
    }
    if (previous.current === data) return
    const last = previous.current
    previous.current = data
    if (round) {
      setOpen(false)
      setDraft(undefined)
      if (last?.round?.id === round.id && (last.round.focusedSeconds !== round.focusedSeconds || (!last.round.complete && round.complete))) {
        window.dispatchEvent(new CustomEvent('session-completed', { detail: { userId: owner } }))
        void useAuthStore.getState().checkAuth()
      }
    }
    if (last?.invitation && !invitation && !round && closedInvite.current !== last.invitation.id && open) setIssue('ended')
    if (last && (last.invitation?.id !== invitation?.id || last.people.filter(item => item.group === 'requests').length !== requests)) {
      window.dispatchEvent(new Event('notifications-updated'))
    }
  }, [data, round, owner, invitation, requests, personal, emitSessionEnd, open])

  const send: Send = async action => {
    if (!token || !owner || pending.current) return false
    pending.current = true
    setIssue(undefined)
    setSaving(true)
    try {
      // A running shared round excludes personal timers. Capture only the
      // old presence so a timer started after leaving cannot be removed.
      const leaving = action.action === 'leave' && round && !round.complete && !round.waiting
      const presence = leaving ? useTimerStore.getState().activeSessions.find(item => item.userId === owner) : undefined
      if (action.action === 'withdraw' || action.action === 'reject') closedInvite.current = action.id
      await mutate(sync(token, open, action), { revalidate: false })
      if (useAuthStore.getState().token !== token) return false
      const target = 'friendId' in action ? action.friendId : friend?.id
      if (target) notifyFriendsChanged(target)
      if (leaving) {
        if (presence) emitSessionEnd(presence.id, 'reset')
        void refreshCache(['/api/timer', owner]).catch(() => {})
        notifyTimerChanged(owner)
        window.dispatchEvent(new CustomEvent('session-completed', { detail: { userId: owner } }))
        void useAuthStore.getState().checkAuth()
      }
      return true
    } catch (e) {
      closedInvite.current = undefined
      setIssue(e instanceof Error && e.message === 'stale' ? 'stale' : 'error')
      void mutate().catch(() => {})
      return false
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  if (!home) return { entry: null, dialog: null, stage: null }
  const label = round ? (round.complete ? t.viewResults : t.viewSession)
    : invitation?.incoming ? t.incoming : recipient ? `${t.waiting} ${contact?.name}` : t.tryFriends
  const detail = contact ? (language === 'es' ? `Con ${contact.name}` : `With ${contact.name}`)
    : requests ? `${t.requests} · ${requests}` : t.shareTimer
  const problem = error ? t.error : issue ? t[issue] : ''
  const refresh = () => {
    setIssue(undefined)
    void mutate().catch(() => {})
  }
  return {
    entry: <button type="button" className={styles.entry} data-no-translate lang={language}
      aria-haspopup={partner ? undefined : 'dialog'} aria-controls={partner ? 'friends-session' : undefined}
      onClick={event => {
        recordFocusFriendsClick(token)
        if (!owner || !token) return window.dispatchEvent(new Event('pomo:open-registration'))
        if (partner) {
          const stage = document.getElementById('friends-session')
          stage?.focus({ preventScroll: true })
          stage?.scrollIntoView({ block: 'center' })
          return
        }
        event.currentTarget.focus({ preventScroll: true })
        setOpen(true)
      }}>
      <span className={styles.portraits} aria-hidden="true">
        <PixelPortrait kind="tomato" />
        <PixelPortrait kind="cat" />
      </span>
      <span className={styles.caption}>
        <strong>{label}</strong>
        {(!recipient || invitation?.incoming) && <small>{detail}</small>}
      </span>
    </button>,
    dialog: <>
      {open && !round && owner && <FocusFriends key={owner} owner={owner} contacts={people} invitation={invitation}
        loading={!data?.full} offset={offset} initialDraft={draft} error={problem} retry={refresh}
        send={send} saving={saving} busy={busy || (!!personal && !(invitation?.incoming && invitation.joinId === personal))}
        onClose={() => { setOpen(false); setDraft(undefined); setIssue(undefined) }} />}
      {!open && invitation?.incoming && contact && dismissed !== invitation.id &&
        <NotificationToast variant="product-update" isVisible duration={0} title="Focus Friends" icon={<Portrait person={contact} size={40} />}
          onClose={() => setDismissed(invitation.id)} message={`${contact.name} ${invitation.joinId && !invitation.tracker ? t.wantsToJoin : t.wantsToFocus}`}
          action={<button type="button" onClick={() => { setDismissed(invitation.id); setOpen(true) }}>{t.review} →</button>} />}
    </>,
    stage: round && contact ? <SharedSession key={round.id} round={round} person={contact} offset={offset} send={send}
      saving={saving} error={problem} retry={refresh} onInviteAgain={async () => {
        if (!await send({ action: 'leave', id: round.id })) return
        setDraft({ friendId: contact.id, plan: round.plan })
        setOpen(true)
      }} /> : null,
  }
}
