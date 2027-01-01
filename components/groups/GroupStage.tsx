'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, LogOut } from 'lucide-react'
import { useTaskMenu } from '@/hooks/useTaskMenu'
import { useWakeLock } from '@/hooks/useWakeLock'
import { checkInRound, closesAt, focusedMs, groupProgress, opensAt, phaseAt, roundStart, sessionEnd, standing } from '@/lib/groups/schedule'
import type { GroupAction, GroupSession } from '@/lib/groups/types'
import { useTimerStore } from '@/store/useTimerStore'
import { SessionType } from '@/types'
import { TaskPicker } from '../TaskPicker'
import { RoomTimerPanel, type TimerView } from '../TimerScreen'
import { clockTime, countdown, dayAndTime, duration, type GroupCopy, type Language } from './copy'
import { me, useGroupHistory, useGroupList } from './useGroups'
import styles from './groups.module.css'

export function GoalBar({ session, now, t, language }: { session: GroupSession; now: number; t: GroupCopy; language: Language }) {
  const { done, goal } = groupProgress(session.plan, session.members, session.goalMinutes, now)
  if (!goal) return null
  return <div className={styles.goal}>
    <span>{t.goal}</span>
    <strong>{done >= goal ? `${t.goalReached} · ${duration(done, language)}` : t.goalOf(duration(done, language), duration(goal, language))}</strong>
    <progress max={goal} value={Math.min(done, goal)} aria-label={t.goal} />
  </div>
}

/** The same choice as at the personal timer. The others see its title. */
function RoomTask({ onSelect }: { onSelect: (title: string) => void }) {
  const menu = useTaskMenu(false)
  const selected = useTimerStore(state => state.selectedTask)
  const options = useTimerStore(state => state.taskOptions)
  return <TaskPicker sessionType={SessionType.WORK} isDisabled={false} isOpen={menu.isTaskMenuOpen}
      onToggle={() => menu.setIsTaskMenuOpen(open => !open)} onClose={() => menu.setIsTaskMenuOpen(false)}
      taskPickerRef={menu.taskPickerRef} taskDropdownRef={menu.taskDropdownRef} selectedTask={selected}
      onSelectTask={task => {
        useTimerStore.getState().setSelectedTask(task)
        onSelect(task?.title.slice(0, 100) ?? '')
      }}
      filteredTaskOptions={options} taskSearch={menu.taskSearch} onTaskSearchChange={menu.setTaskSearch} hasTaskOptions={options.length > 0} />
}

/** After the session: what came of it, and the next one, while the person is still here. */
function Result({ session, now, t, language, act, saving, onClose, primary, secondary }: {
  session: GroupSession; now: number; t: GroupCopy; language: Language
  act: (session: GroupSession, action: GroupAction) => Promise<boolean>
  saving: boolean; onClose: () => void; primary: string; secondary: string
}) {
  const { plan, members } = session
  const { history } = useGroupHistory()
  const { data } = useGroupList()
  const came = members.filter(member => member.round > 0).length
  const regular = history?.recent.find(item => item.id === session.id)?.regular
  const waiting = data?.sessions.filter(item => {
    const member = me(item)
    return member && standing(item.plan, member, now) === 'waiting'
  }) ?? []
  const booked = waiting[0]
  // Once its door is open, joining would start the next session over this result.
  const next = booked ? undefined : data?.sessions.find(item => !me(item) && now < opensAt(item.plan, 1) && item.plan.startsAt >= sessionEnd(plan))
  return <>
    <p className={`timer-mode-tab ${styles.people}`}>
      {came > 1 && <>{t.groupFocused(duration(groupProgress(plan, members, null, now).done, language))} · {t.peopleCount(came)}<br /></>}
      {t.youFocused(duration(focusedMs(plan, me(session)!, now), language))}
      {regular && <><br />{t.met(regular.sessions, regular.name)}</>}
    </p>
    <div className={`timer-actions ${styles.here}`}>
      <button type="button" onClick={onClose} className={next ? secondary : primary}><Check size={20} aria-hidden="true" /><span>{t.done}</span></button>
      {next && <button type="button" className={primary} disabled={saving}
        onClick={() => void act(next, { action: 'join', task: useTimerStore.getState().selectedTask?.title?.slice(0, 100) })}>
        <span>{t.joinNext(clockTime(next.plan.startsAt, language))}</span>
      </button>}
    </div>
    {booked && <small role="status" className={`timer-mode-tab ${styles.people}`}>{t.youAreIn(dayAndTime(roundStart(booked.plan, me(booked)!.first), now, language))}</small>}
  </>
}

/** The room of a group session: the personal timer with the group's schedule, so there is nothing to start or pause. */
export default function GroupStage({ session, now, t, language, act, saving, error, render = view => <RoomTimerPanel view={view} />, onClose }: {
  session: GroupSession
  now: number
  t: GroupCopy
  language: Language
  act: (session: GroupSession, action: GroupAction) => Promise<boolean>
  saving: boolean
  error?: string
  /** Draws the timer. On the home page this is the personal timer with its own look. */
  render?: (view: TimerView) => ReactNode
  /** Back to the personal timer. Before the check-in the place is kept. */
  onClose: () => void
}) {
  const { plan } = session
  const mine = me(session)!
  const { phase, round, start, end } = phaseAt(plan, now)
  const state = standing(plan, mine, now)
  const due = checkInRound(plan, mine, now)
  const [asking, setAsking] = useState(false)
  const finished = state === 'finished'
  const running = state === 'in' && phase !== 'waiting' && !finished
  useWakeLock(running)
  // Until this member's first round begins, the timer stands still and the countdown above it runs.
  const begins = roundStart(plan, mine.first)
  const before = now < begins
  const label = before ? t.waiting : phase === 'break' ? t.rest : t.focus
  const left = countdown((before ? begins : end) - now, language)
  const title = finished ? null : `${left} · ${label} | Pomo Cowork`

  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // The button that led here is gone, so the focus moves into the room.
    const frame = requestAnimationFrame(() => {
      if (!document.activeElement || document.activeElement === document.body) root.current?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [])

  const previousTitle = useRef<string>()
  useEffect(() => {
    if (title) {
      previousTitle.current ??= document.title
      document.title = title
    }
  }, [title])
  useEffect(() => () => {
    if (previousTitle.current !== undefined) document.title = previousTitle.current
  }, [])

  // The timer's own classes, so every window design colours them like Start and Stop.
  const tab = 'timer-mode-tab'
  const button = 'px-6 py-3 rounded-xl font-medium transition-colors flex items-center justify-center space-x-2'
  const primary = `timer-primary-action bg-rose-500 hover:bg-rose-600 text-white ${button}`
  const secondary = `timer-stop-action bg-gray-200 hover:bg-gray-300 text-gray-700 ${button}`
  const below = <div ref={root} id="group-session" tabIndex={-1} className={styles.room} role="group" aria-label={session.title ?? t.session}
    data-no-translate lang={language}>
    {finished ? <Result session={session} now={now} t={t} language={language} act={act} saving={saving} onClose={onClose} primary={primary} secondary={secondary} />
      : <RoomTask onSelect={task => void act(session, { action: 'task', task })} />}

    {asking && !finished && <p className={`${tab} ${styles.people}`}>{t.leaveAsk}</p>}
    {!finished && <div className={`timer-actions ${styles.here}`}>
      {asking ? <>
          <button type="button" className={secondary} disabled={saving} onClick={() => void act(session, { action: 'leave' })}><span>{t.leaveYes}</span></button>
          <button type="button" className={primary} autoFocus onClick={() => setAsking(false)}><span>{t.stay}</span></button>
        </> : <>
          {state === 'waiting' ? <button type="button" className={secondary} onClick={onClose}><LogOut size={20} aria-hidden="true" /><span>{t.exitRoom}</span></button>
            : <button type="button" className={secondary} disabled={saving}
              onClick={() => phase === 'waiting' ? void act(session, { action: 'leave' }) : setAsking(true)}>
              <LogOut size={20} aria-hidden="true" /><span>{t.leave}</span>
            </button>}
          {due !== null && <button type="button" className={primary} disabled={saving} onClick={() => void act(session, { action: 'check-in' })}>
            <Check size={20} aria-hidden="true" /><span>{t.here}</span>
          </button>}
        </>}
    </div>}
    {due !== null ? <small className={`${tab} ${styles.people}`}>{t.checkInBy(clockTime(closesAt(plan, due), language))}</small>
      : state === 'waiting' && <small className={`${tab} ${styles.people}`}>{t.placeKept(clockTime(opensAt(plan, mine.first), language))}</small>}
    {error && <p role="alert" className={styles.problem}>{error}</p>}
  </div>

  return <>{render({
    seconds: finished ? 0 : before ? plan.minutes * 60 : Math.max(0, Math.ceil((end - now) / 1000)),
    progress: finished ? 100 : before ? 0 : Math.min(100, Math.max(0, (now - start) / Math.max(1, end - start) * 100)),
    moving: running,
    type: !finished && !before && phase === 'break' ? SessionType.SHORT_BREAK : SessionType.WORK,
    label: finished ? t.complete : before ? t.focus : label,
    status: finished ? t.complete
      : before ? <span className={styles.startsIn}>{t.waiting} <strong>{left}</strong></span>
        : <span>{label}{plan.rounds > 1 && ` · ${t.round(round, plan.rounds)}`}</span>,
    below,
  })}</>
}
