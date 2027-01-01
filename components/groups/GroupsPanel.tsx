'use client'

import Link from 'next/link'
import { ArrowLeft, ArrowRight, CalendarPlus } from 'lucide-react'
import { joinRound, opensAt, phaseAt, roundStart, sessionEnd, standing, totalMinutes } from '@/lib/groups/schedule'
import type { GroupSession } from '@/lib/groups/types'
import { useTimerStore } from '@/store/useTimerStore'
import friends from '../friends/FocusFriends.module.css'
import { useI18n } from '../I18nProvider'
import { clockTime, countdown, dayAndTime, duration, groupCopy, type GroupCopy, type Language } from './copy'
import GroupInvite from './GroupInvite'
import PlanForm from './PlanForm'
import { Faces, PeopleCount } from './Roster'
import { Status, usePlanning, worthShowing } from './SessionsPage'
import { me, useGroupAction, useGroupList, useNow, usePresence } from './useGroups'
import styles from './groups.module.css'

/** One session to join now and a few for later. The page has them all. */
const LATER = 3

/** Group sessions in the drawer on the home page: what this person signed up for, and what to join. */
export default function GroupsPanel({ onEnter }: {
  /** Opens the room of a session in place of the personal timer. */
  onEnter: (id: string) => void
}) {
  const { language } = useI18n()
  const t = groupCopy[language]
  const { data, error, mutate } = useGroupList()
  const offset = data?.offset ?? 0
  const now = useNow(offset)
  const planning = usePlanning()
  const sessions = data?.sessions.filter(session => worthShowing(session, now)) ?? []
  const mine = sessions.filter(session => {
    const member = me(session)
    return member && ['waiting', 'in'].includes(standing(session.plan, member, now))
  })
  // One person is in one place, so what overlaps with their own session is not on offer.
  const open = sessions.filter(({ plan, members }) => !members.some(member => member.me) && joinRound(plan, now) &&
    !mine.some(own => plan.startsAt < sessionEnd(own.plan) && own.plan.startsAt < sessionEnd(plan)))
  const next = mine.length ? undefined : open[0]
  const later = open.slice(next ? 1 : 0).slice(0, LATER)

  if (planning.open) return <div className={friends.friends}>
    <div className={friends.content}>
      <div className={styles.planHead}>
        <button type="button" className={friends.back} onClick={planning.close} aria-label={t.backToList} title={t.backToList}><ArrowLeft size={17} aria-hidden="true" /></button>
        <h3>{t.plan}</h3>
      </div>
      <div className={friends.session}>
        <p>{t.publicHint}</p>
        <PlanForm onCreated={session => {
          planning.close()
          enterUnlessTiming(session.id, onEnter)
        }} />
      </div>
    </div>
  </div>

  return <>
    <div className={styles.panelBody}>
      {!data ? <Status failed={!!error} retry={() => void mutate()} /> : <>
        {mine.length > 0
          ? <div className={styles.tickets}>{mine.map(session => <Ticket key={session.id} session={session} offset={offset} t={t} language={language} onEnter={onEnter} />)}</div>
          : <p className={styles.panelIntro}>{t.intro}</p>}
        {next && <Offer key={next.id} session={next} now={now} t={t} language={language} onEnter={onEnter} featured />}
        {later.length > 0 && <section>
          <h3>{t.later}</h3>
          {later.map(session => <Offer key={session.id} session={session} now={now} t={t} language={language} onEnter={onEnter} />)}
        </section>}
        {!mine.length && !open.length && <p className={styles.panelEmpty}>{t.none}</p>}
      </>}
    </div>
    <footer className={styles.panelFoot}>
      <button type="button" data-primary={(data && !mine.length && !next) || undefined} onClick={planning.start}><CalendarPlus size={15} aria-hidden="true" />{t.plan}</button>
      <Link href="/sessions" prefetch={false}>{t.all}</Link>
    </footer>
  </>
}

/** A personal timer that is still running keeps its place. A check-in has already stopped it. */
function enterUnlessTiming(id: string, onEnter: (id: string) => void) {
  if (!useTimerStore.getState().currentSession) onEnter(id)
}

function Ticket({ session, offset, t, language, onEnter }: {
  session: GroupSession; offset: number; t: GroupCopy; language: Language; onEnter: (id: string) => void
}) {
  const { act, saving, error } = useGroupAction()
  return <GroupInvite session={session} offset={offset} t={t} language={language} onOpen={() => onEnter(session.id)} act={async (target, action) => {
    const done = await act(target, action)
    if (done && action.action === 'check-in') onEnter(session.id)
    return done
  }} saving={saving} error={error && t.errors[error]} />
}

function Offer({ session, now, t, language, onEnter, featured = false }: {
  session: GroupSession; now: number; t: GroupCopy; language: Language; onEnter: (id: string) => void; featured?: boolean
}) {
  const { act, saving, error } = useGroupAction()
  const timing = useTimerStore(state => state.currentSession !== null)
  const { plan } = session
  const { present } = usePresence()
  const here = present(session, now)
  const waiting = phaseAt(plan, now).phase === 'waiting'
  const round = joinRound(plan, now)
  if (!round) return null
  const immediate = now >= opensAt(plan, round)
  const time = waiting ? dayAndTime(plan.startsAt, now, language) : t.until(clockTime(sessionEnd(plan), language))
  // The button says what happens: in at once, in with the next round, or a place for later.
  const label = immediate ? t.joinNow : round > 1 ? t.joinAt(clockTime(roundStart(plan, round), language)) : t.countMeIn
  const people = <PeopleCount count={here.length} label={waiting ? t.joined(here.length) : t.focusing(here.length)} />
  const about = [session.title, session.room?.name, duration(totalMinutes(plan) * 60_000, language)].filter(Boolean).join(' · ')

  return <div className={styles.offer} data-featured={featured || undefined}>
    <Link href={`/sessions/${session.id}`} prefetch={false}>
      {featured && <span className={styles.offerStatus} data-live={!waiting || undefined}>
        {waiting ? <>{t.waiting} {countdown(plan.startsAt - now, language)}</> : here.length ? t.liveNow : t.round(phaseAt(plan, now).round, plan.rounds)}</span>}
      <strong>{time}</strong>
      <span>{about}</span>
      <span className={featured ? styles.offerPeople : undefined}>
        {people}{featured && <Faces members={here} size={24} />}
      </span>
    </Link>
    <button type="button" className={featured ? styles.primary : undefined} disabled={saving} aria-label={`${label} · ${time}`}
      onClick={async () => {
        const joined = await act(session, { action: 'join', task: useTimerStore.getState().selectedTask?.title?.slice(0, 100) })
        if (joined) enterUnlessTiming(session.id, onEnter)
      }}>
      {saving ? t.joining : label}{featured && <ArrowRight size={15} aria-hidden="true" />}
    </button>
    {timing && immediate && <p className={styles.note}>{t.timerStops}</p>}
    {error && <p className={styles.problem} role="alert">{t.errors[error]}</p>}
  </div>
}
