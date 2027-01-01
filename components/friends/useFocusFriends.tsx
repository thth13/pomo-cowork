'use client'

import { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import useSWR, { mutate as refreshCache } from 'swr'
import { useAuthStore } from '@/store/useAuthStore'
import { useConnectionStore } from '@/store/useConnectionStore'
import { useTimerActionsStore } from '@/store/useTimerActionsStore'
import { useTimerStore } from '@/store/useTimerStore'
import { notifyFriendsChanged, notifyPairsChanged, useSocket } from '@/hooks/useSocket'
import { notifyTimerChanged } from '@/lib/timerEvents'
import { sendMessageToServiceWorker } from '@/lib/serviceWorker'
import type { Draft, Send } from '@/lib/friends/types'
import { useI18n } from '../I18nProvider'
import NotificationToast from '../NotificationToast'
import type { Drawer, DrawerTab } from '../together/useDrawer'
import { PixelPortrait, Portrait } from './Portrait'
import { copy, person, syncFriends } from './friends'
import styles from './FocusFriends.module.css'

const FocusFriends = dynamic(() => import('./FocusFriends'), { ssr: false })
const SharedSession = dynamic(() => import('./SharedSession'), { ssr: false })

const TAB: DrawerTab = 'friends'

export function useFocusFriends(home: boolean, drawer: Drawer) {
  const { language } = useI18n()
  const t = copy[language]
  const owner = useAuthStore(state => state.user?.isAnonymous ? undefined : state.user?.id)
  const token = useAuthStore(state => state.token)
  const { show: showDrawer, close: closeDrawer } = drawer
  const open = drawer.state?.tab === TAB
  const [draft, setDraft] = useState<Draft>()
  const [dismissed, setDismissed] = useState('')
  const [saving, setSaving] = useState(false)
  const [issue, setIssue] = useState<'stale' | 'error' | 'ended'>()
  const pending = useRef(false)
  const missed = useRef(false)
  const connected = useConnectionStore(state => state.isConnected)
  const [pollEvery, setPollEvery] = useState(30000)
  const closedInvite = useRef<string>()
  const { emitSessionEnd } = useSocket()
  const personal = useTimerStore(state => state.currentSession?.id)
  const busy = useTimerActionsStore(state => state.busy)
  const { data, mutate, error } = useSWR<Awaited<ReturnType<typeof syncFriends>>>(home && token && owner ? ['/api/friends', owner] : null,
    () => syncFriends(token!, open), {
      // A plain number, because SWR restarts the wait whenever a new function is passed.
      refreshInterval: pollEvery,
      dedupingInterval: 800, refreshWhenHidden: false, errorRetryCount: 2,
    })
  const round = data?.round
  // The socket signals changes and local timers cover deadlines, so a connected page only polls as a safety net.
  // An open panel also shows friends' personal timers, which send no signal.
  const nextPoll = round?.waiting ? 2000 : round && !round.complete ? (connected ? 30000 : 5000)
    : data?.invitation ? 3000 : open ? 7000 : connected ? 120000 : 30000
  useEffect(() => setPollEvery(nextPoll), [nextPoll])
  const publicPhase = round && !round.waiting && !round.complete && !round.alone ? round.end : null
  const lastPhase = useRef<number | null>(null)
  useEffect(() => {
    if (lastPhase.current !== publicPhase) notifyPairsChanged()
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
    closeDrawer(TAB)
    setDraft(undefined)
    setIssue(undefined)
    previous.current = undefined
    if (!home || !owner) return
    const show = () => {
      const stage = document.getElementById('friends-session')
      if (stage) stage.scrollIntoView({ block: 'center' })
      else showDrawer(TAB)
    }
    const url = new URL(window.location.href)
    if (url.searchParams.has('friends')) {
      show()
      url.searchParams.delete('friends')
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
    }
    window.addEventListener('pomo:open-friends', show)
    return () => window.removeEventListener('pomo:open-friends', show)
  }, [home, owner, showDrawer, closeDrawer])

  useEffect(() => {
    if (open) return
    setDraft(undefined)
    setIssue(undefined)
  }, [open])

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
        if (pending.current) missed.current = true
        else void mutate().catch(() => {})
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
      // Only when it starts: the drawer can be opened again during the session.
      if (last?.round?.id !== round.id) closeDrawer(TAB)
      if (last?.round?.id === round.id && (last.round.focusedSeconds !== round.focusedSeconds || (!last.round.complete && round.complete))) {
        window.dispatchEvent(new CustomEvent('session-completed', { detail: { userId: owner } }))
        void useAuthStore.getState().checkAuth()
      }
    }
    if (last?.invitation && !invitation && !round && closedInvite.current !== last.invitation.id && open) setIssue('ended')
    if (last && (last.invitation?.id !== invitation?.id || last.people.filter(item => item.group === 'requests').length !== requests)) {
      window.dispatchEvent(new Event('notifications-updated'))
    }
  }, [data, round, owner, invitation, requests, personal, emitSessionEnd, open, closeDrawer])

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
      await mutate(syncFriends(token, open, action), { revalidate: false })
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
      // The reply may be older than a change signalled while it was on its way.
      if (missed.current) void mutate().catch(() => {})
      missed.current = false
    }
  }

  if (!home) return { section: { panel: null }, toast: null, stage: null }
  const problem = error ? t.error : issue ? t[issue] : ''
  const refresh = () => {
    setIssue(undefined)
    void mutate().catch(() => {})
  }
  return {
    section: {
      count: requests + (invitation?.incoming ? 1 : 0),
      status: [invitation?.incoming && t.incoming, requests > 0 && `${t.requests}: ${requests}`].filter(Boolean).join('. '),
      panel: !owner || !token ? <div className={`${styles.friends} ${styles.notice}`}>
        <span className={styles.pair} aria-hidden="true"><PixelPortrait kind="tomato" /><PixelPortrait kind="cat" /></span>
        <p>{t.guestHint}</p>
        <button type="button" className={styles.primary} onClick={() => {
          closeDrawer()
          window.dispatchEvent(new Event('pomo:open-registration'))
        }}>{t.signUp}</button>
      </div> : round && contact ? <div className={`${styles.friends} ${styles.notice}`}>
        <Portrait person={contact} size={60} />
        <strong>{t.shared} {contact.name}</strong>
        <button type="button" className={styles.primary} onClick={() => {
          closeDrawer()
          const stage = document.getElementById('friends-session')
          stage?.focus({ preventScroll: true })
          stage?.scrollIntoView({ block: 'center' })
        }}>{round.complete ? t.viewResults : t.viewSession}</button>
      </div> : <FocusFriends key={owner} owner={owner} contacts={people} invitation={invitation}
        loading={!data?.full} offset={offset} initialDraft={draft} error={problem} retry={refresh}
        send={send} saving={saving} busy={busy || (!!personal && !(invitation?.incoming && invitation.joinId === personal))}
        pinned={!!drawer.state?.pinned} />,
    },
    toast: <>
      {!open && invitation?.incoming && contact && dismissed !== invitation.id &&
        <NotificationToast variant="product-update" isVisible duration={0} title="Focus Friends" icon={<Portrait person={contact} size={40} />}
          onClose={() => setDismissed(invitation.id)} message={`${contact.name} ${invitation.joinId && !invitation.tracker ? t.wantsToJoin : t.wantsToFocus}`}
          action={<button type="button" onClick={() => { setDismissed(invitation.id); showDrawer(TAB) }}>{t.review} →</button>} />}
    </>,
    stage: round && contact ? <SharedSession key={round.id} round={round} person={contact} offset={offset} send={send}
      saving={saving} error={problem} retry={refresh} onInviteAgain={async () => {
        if (!await send({ action: 'leave', id: round.id })) return
        setDraft({ friendId: contact.id, plan: round.plan })
        showDrawer(TAB)
      }} /> : null,
  }
}
