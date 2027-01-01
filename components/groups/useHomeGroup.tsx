'use client'

import { checkInRound, joinRound, roundStart, standing } from '@/lib/groups/schedule'
import type { GroupSession } from '@/lib/groups/types'
import { useTimerStore } from '@/store/useTimerStore'
import { useI18n } from '../I18nProvider'
import type { RoomTimer } from '../TimerScreen'
import { clockTime, dayAndTime, groupCopy, type GroupCopy, type Language } from './copy'
import GroupInvite from './GroupInvite'
import GroupPeople from './GroupPeople'
import GroupStage from './GroupStage'
import { me, useGroupAction, useGroupAlerts, useGroupList, useNow, usePresence, useRoom, useStoredIds, useStoredReminder } from './useGroups'

/** The group session this person belongs to right now, the next one they signed up for, and whether others are at it. */
function pick(sessions: GroupSession[], now: number, closed: string[], present: ReturnType<typeof usePresence>['present']) {
  const states = sessions.map(session => {
    const member = me(session)
    return { session, member, state: member && standing(session.plan, member, now) }
  })
  const current = states.find(({ session, state, member }) => member?.round && state !== 'left' &&
    (state === 'in' || !closed.includes(session.id)))?.session
  const coming = states.find(({ state }) => state === 'waiting')?.session
  const live = states.some(({ session, state }) => !state && now >= session.plan.startsAt && joinRound(session.plan, now) &&
    present(session, now).length > 0)
  return { current, coming, live }
}

function Alerts({ session, offset, t }: { session: GroupSession; offset: number; t: GroupCopy }) {
  useGroupAlerts(session, useNow(offset), t)
  return null
}

function Stage({ session, offset, t, language, render, onClose }: {
  session: GroupSession; offset: number; t: GroupCopy; language: Language; render: Parameters<RoomTimer>[0]; onClose: () => void
}) {
  const now = useNow(offset)
  const { act, saving, error } = useGroupAction()
  return <GroupStage session={session} now={now} t={t} language={language} act={act} saving={saving}
    error={error && t.errors[error]} render={render} onClose={onClose} />
}

export function useHomeGroup({ enabled, busy, quiet, floating }: {
  enabled: boolean
  /** Another shared session already occupies the timer. */
  busy: boolean
  /** Private focus: only what this person has signed up for. */
  quiet: boolean
  floating: boolean
}) {
  const { language } = useI18n()
  const t = groupCopy[language]
  const { data } = useGroupList(null, enabled)
  const { act, saving, error } = useGroupAction()
  const [closed, close] = useStoredIds('pomo:groups:closed:v1')
  const [entered, enter] = useRoom()
  const timing = useTimerStore(state => state.currentSession !== null)
  const { present } = usePresence()
  const offset = data?.offset ?? 0
  useStoredReminder(data?.sessions, offset, true)
  if (!enabled) return { timer: undefined, room: undefined, door: undefined, calling: false, tab: {}, enter }

  // The list is loaded again at every change of phase, so this does not need a clock of its own.
  const now = Date.now() + offset
  const { current, coming, live } = pick(data?.sessions ?? [], now, closed, present)
  // Before the check-in the room is open only for those who went in, and never over a running timer.
  const room = !current && !timing && data?.sessions.find(session => {
    const member = me(session)
    return session.id === entered && member && standing(session.plan, member, now) === 'waiting'
  }) || undefined
  const shown = current ?? room
  const mine = current ?? coming
  // Without an answer the place is lost, so this call never waits behind the drawer. The room has its own button.
  const calling = !current && !busy && coming?.id !== room?.id && !!coming && checkInRound(coming.plan, me(coming)!, now) !== null
  const start = coming && roundStart(coming.plan, me(coming)!.first)
  return {
    calling,
    enter,
    timer: shown && !busy
      ? ((render => <Stage key={shown.id} session={shown} offset={offset} t={t} language={language} render={render} onClose={() => {
        enter(null)
        if (current) close(current.id)
      }} />) satisfies RoomTimer) : undefined,
    /** Replaces the list of active sessions while the room is open. */
    room: shown && !busy ? {
      label: now >= shown.plan.startsAt ? t.whoIsHere : t.whoIsComing,
      count: present(shown, now).length,
      people: (collapsed: boolean) => <GroupPeople key={shown.id} session={shown} offset={offset} t={t} language={language} collapsed={collapsed} />,
    } : undefined,
    door: <>
      {mine && <Alerts key={`alerts-${mine.id}`} session={mine} offset={offset} t={t} />}
      {calling && <GroupInvite key={coming.id} session={coming} offset={offset} t={t} language={language} act={act} saving={saving}
        error={error && t.errors[error]} floating={floating} />}
    </>,
    /** What the drawer's tab says while it is closed. */
    tab: start ? { note: start - now < 86_400_000 ? clockTime(start, language) : undefined, status: t.youAreIn(dayAndTime(start, now, language)) }
      : live && !quiet ? { live: true, status: t.liveNow } : {},
  }
}
