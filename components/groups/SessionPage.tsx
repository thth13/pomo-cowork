'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ArrowRight, CalendarPlus, Check, DoorOpen, X } from 'lucide-react'
import { checkInRound, closesAt, joinRound, opensAt, phaseAt, roundStart, sessionEnd, standing, totalMinutes } from '@/lib/groups/schedule'
import type { GroupSession } from '@/lib/groups/types'
import { useTimerStore } from '@/store/useTimerStore'
import { useI18n } from '../I18nProvider'
import Navbar from '../Navbar'
import PersonalNavigation from '../PersonalNavigation'
import { clockTime, countdown, dayAndTime, duration, groupCopy, type GroupCopy, type Language } from './copy'
import CopyLink from './CopyLink'
import GroupStage, { GoalBar } from './GroupStage'
import { Roster } from './Roster'
import { planLabel } from './SessionRow'
import { me, rememberRoom, useGroup, useGroupAction, useGroupAlerts, useNow, usePresence, useStoredReminder } from './useGroups'
import styles from './groups.module.css'

function downloadCalendar(session: GroupSession, t: GroupCopy) {
  const stamp = (at: number) => new Date(at).toISOString().replace(/[-:]|\.\d{3}/g, '')
  const text = (value: string) => value.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n')
  const url = `${window.location.origin}/sessions/${session.id}`
  const file = new Blob([[
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pomo Cowork//Group sessions//EN', 'BEGIN:VEVENT', `UID:${session.id}@pomo-cowork`,
    `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(session.plan.startsAt)}`, `DTEND:${stamp(sessionEnd(session.plan))}`,
    `SUMMARY:${text(session.title ?? t.session)}`, `DESCRIPTION:${text(t.doorHint)}`, `URL:${url}`, `LOCATION:${url}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(t.doorHint)}`, 'TRIGGER:-PT5M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n')], { type: 'text/calendar' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = 'pomo-session.ics'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export default function SessionPage({ id, initial }: { id: string; initial: { session: GroupSession; serverNow: number } | null }) {
  const { language } = useI18n()
  const t = groupCopy[language]
  const { data, error, mutate, fresh } = useGroup(id, initial)
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const session = data?.session
  return <div className="community-page garden-page" data-no-translate lang={language}>
    <Navbar compact />
    <main className="community-layout personal-page-frame">
      <PersonalNavigation />
      {/* Times are shown in the visitor's own zone, which only the browser knows. */}
      {session && mounted && !(error?.code === 'missing') ? <Session session={session} offset={data.offset} fresh={fresh} t={t} language={language} />
        : error ? <div className="community-panel community-state"><DoorOpen aria-hidden="true" />
          <h1>{error.code === 'missing' ? t.missing : t.loadError}</h1>
          {error.code === 'missing' ? <a href="/sessions/next" className="community-button community-button-primary">{t.next}</a>
            : <button type="button" className="community-button" onClick={() => void mutate()}>{t.retry}</button>}</div>
          : <header className={`community-panel ${styles.hero}`}><h1>{t.slogan}</h1><p>{t.pitch}</p></header>}
    </main>
  </div>
}

function Session({ session, offset, fresh, t, language }: { session: GroupSession; offset: number; fresh: boolean; t: GroupCopy; language: Language }) {
  const now = useNow(offset)
  const { act, saving, error } = useGroupAction()
  const timing = useTimerStore(state => state.currentSession !== null)
  const [cancelling, setCancelling] = useState(false)
  useGroupAlerts(session, now, t)
  useStoredReminder([session], offset, false)
  const { plan, members } = session
  const mine = me(session)
  const state = mine && standing(plan, mine, now)
  const { phase, round } = phaseAt(plan, now)
  const due = mine ? checkInRound(plan, mine, now) : null
  const joinable = mine ? null : joinRound(plan, now)
  const [seen, setSeen] = useState(false)
  const stage = !!mine?.round && (state === 'in' || (state === 'finished' && !seen))
  const problem = error && <p role="alert" className="community-error">{t.errors[error]}</p>
  const here = usePresence().present(session, now)
  const first = mine?.first ?? joinable ?? 1
  const start = roundStart(plan, first)

  if (stage) return <>
    <div className="community-panel">
      <GroupStage session={session} now={now} t={t} language={language} act={act} saving={saving} error={error && t.errors[error]} onClose={() => setSeen(true)} />
    </div>
    <section className={`community-panel ${styles.below}`}>
      <header className="community-panel-heading"><h2>{t.whoIsHere}</h2><CopyLink id={session.id} t={t} className={`community-button ${styles.headingLink}`} /></header>
      <Roster session={session} now={now} t={t} language={language} />
      <GoalBar session={session} now={now} t={t} language={language} />
    </section>
  </>

  return <>
    <header className={`community-panel ${styles.hero}`}>
      <p className="community-eyebrow">{[session.title ?? t.session, session.official ? t.official : null].filter(Boolean).join(' · ')}
        {session.room && <Link href={`/rooms/${session.room.id}`} prefetch={false}>{session.room.name}</Link>}</p>
      <h1>{t.slogan}</h1>
      <p>{t.pitch}</p>
    </header>
    <div className={styles.columns}>
      <section className={`community-panel ${styles.ticket}`}>
        <p className={styles.when}>{dayAndTime(plan.startsAt, now, language)}</p>
        <p className={styles.length}>{plan.rounds > 1 && `${planLabel(plan, t)} · `}{clockTime(plan.startsAt, language)}–{clockTime(sessionEnd(plan), language)} · {duration(totalMinutes(plan) * 60_000, language)}</p>
        {phase === 'complete' ? <p className={styles.state}>{t.over}</p>
          : phase !== 'waiting' ? <p className={styles.live}><i aria-hidden="true" />{phase === 'break' ? t.rest : t.liveNow} · {t.round(round, plan.rounds)}</p>
            : <div className={styles.countdown} role="timer"><span>{t.waiting}</span><strong>{countdown(plan.startsAt - now, language)}</strong></div>}

        {phase === 'complete' || (!mine && !joinable) || state === 'left' || state === 'missed' ? <>
          <p className="community-muted">{state === 'left' ? t.leftHint : state === 'missed' ? t.missedHint : phase === 'complete' ? null : t.tooLate}</p>
          <a href="/sessions/next" className="community-button community-button-primary">{t.next}<ArrowRight size={16} aria-hidden="true" /></a>
        </> : mine ? <>
          {due !== null ? <>
            <button type="button" className={styles.primary} disabled={saving} onClick={() => void act(session, { action: 'check-in' })}><Check size={17} aria-hidden="true" />{t.here}</button>
            <p className="community-muted">{t.checkInBy(clockTime(closesAt(plan, due), language))}{timing && ` ${t.timerStops}`}</p>
          </> : <p className={styles.confirmed}><Check size={17} aria-hidden="true" />{t.youAreIn(dayAndTime(start, now, language))}</p>}
          {due === null && !timing && <Link href={language === 'es' ? '/es' : '/'} className={styles.primary} onClick={() => rememberRoom(session.id)}>{t.openRoom}<ArrowRight size={16} aria-hidden="true" /></Link>}
          <button type="button" className={`community-link ${styles.giveUp}`} disabled={saving} onClick={() => void act(session, { action: 'leave' })}>{t.cancelPlace}</button>
        </> : <>
          <button type="button" className={styles.primary} disabled={saving || !fresh}
            onClick={() => void act(session, { action: 'join', task: useTimerStore.getState().selectedTask?.title?.slice(0, 100) })}>
            {saving ? t.joining : joinable && joinable > 1 ? t.joinRound(joinable) : t.joinSession}<ArrowRight size={16} aria-hidden="true" /></button>
          {timing && joinable && now >= opensAt(plan, joinable) && <p className="community-muted">{t.timerStops}</p>}
        </>}
        {problem}
        {phase !== 'complete' && <div className={styles.share}>
          <CopyLink id={session.id} t={t} className="community-button" />
          {phase === 'waiting' && <button type="button" className="community-button" onClick={() => downloadCalendar(session, t)}><CalendarPlus size={15} aria-hidden="true" />{t.calendar}</button>}
          {session.canCancel && phase === 'waiting' && (cancelling ? <div className={styles.cancel}><span>{t.cancelAsk}</span>
            <button type="button" className="community-button community-button-danger" disabled={saving} onClick={async () => {
              if (await act(session, { action: 'cancel' })) window.location.assign('/sessions')
            }}>{t.cancelSession}</button>
            <button type="button" className="community-button" autoFocus onClick={() => setCancelling(false)}>{t.keep}</button></div>
            : <button type="button" className="community-button" onClick={() => setCancelling(true)}><X size={15} aria-hidden="true" />{t.cancelSession}</button>)}
        </div>}
      </section>
      <section className="community-panel">
        <header className="community-panel-heading"><h2>{phase === 'waiting' ? t.whoIsComing : t.whoIsHere}</h2>
          {here.length > 0 && <span className="community-badge">{here.length}</span>}</header>
        {members.length ? <Roster session={session} now={now} t={t} language={language} /> : <p className="community-muted">{t.empty}</p>}
        {members.length > 0 && <GoalBar session={session} now={now} t={t} language={language} />}
      </section>
    </div>
    <section className={`community-panel ${styles.rules}`}>
      <h2>{t.rulesTitle}</h2>
      <ol>{t.rules.map(([title, text]) => <li key={title}><strong>{title}</strong><p>{text}</p></li>)}</ol>
    </section>
  </>
}
