'use client'

import { useState } from 'react'
import { CalendarPlus } from 'lucide-react'
import { groupProgress, joinRound, sessionEnd } from '@/lib/groups/schedule'
import type { GroupSession } from '@/lib/groups/types'
import { useAuthStore } from '@/store/useAuthStore'
import { useI18n } from '../I18nProvider'
import Navbar from '../Navbar'
import PersonalNavigation from '../PersonalNavigation'
import { groupCopy } from './copy'
import PlanDialog from './PlanDialog'
import SessionRow from './SessionRow'
import { me, useGroupList, useNow, useStoredReminder } from './useGroups'
import styles from './groups.module.css'

/** An empty session that nobody can start any more is of no use to anyone. */
export const worthShowing = ({ plan, members }: GroupSession, now: number) =>
  now < sessionEnd(plan) && (joinRound(plan, now) === 1 || groupProgress(plan, members, null, now).active > 0)

export function usePlanning() {
  const [open, setOpen] = useState(false)
  const account = useAuthStore(state => state.isAuthenticated && !state.user?.isAnonymous)
  return { open, close: () => setOpen(false), start: () => account ? setOpen(true) : window.dispatchEvent(new Event('pomo:open-registration')) }
}

export function Status({ failed, retry }: { failed: boolean; retry: () => void }) {
  const { language } = useI18n()
  const t = groupCopy[language]
  return failed ? <div className="community-error" role="alert"><p>{t.loadError}</p>
    <button type="button" className="community-button" onClick={retry}>{t.retry}</button></div>
    : <p className="community-muted" role="status">{t.loading}</p>
}

export default function SessionsPage() {
  const { language } = useI18n()
  const t = groupCopy[language]
  const { data, error, mutate } = useGroupList()
  const now = useNow(data?.offset ?? 0)
  const planning = usePlanning()
  useStoredReminder(data?.sessions, data?.offset ?? 0, true)
  const current = data?.sessions.filter(session => worthShowing(session, now)) ?? []
  const section = (heading: string, sessions: GroupSession[]) => sessions.length > 0 && <section className={`community-panel ${styles.listing}`}>
    <h2>{heading}</h2>
    <ul className={styles.rows}>{sessions.map(session => <SessionRow key={session.id} session={session} now={now} t={t} language={language} />)}</ul>
  </section>

  return <div className="community-page garden-page" data-no-translate lang={language}>
    <Navbar compact />
    <main className="community-layout personal-page-frame">
      <PersonalNavigation />
      <header className={`community-panel community-intro ${styles.intro}`}>
        <div><h1>{t.title}</h1><p>{t.pitch}</p></div>
        <button type="button" className="community-button community-button-primary" onClick={planning.start}><CalendarPlus size={16} aria-hidden="true" />{t.plan}</button>
      </header>
      {!data ? <div className="community-panel"><Status failed={!!error} retry={() => void mutate()} /></div> : <>
        {section(t.yours, current.filter(me))}
        {section(t.upcoming, current.filter(session => !me(session)))}
        {!current.length && <div className="community-panel"><p className="community-muted">{t.none}</p></div>}
      </>}
    </main>
    <PlanDialog open={planning.open} onClose={planning.close} t={t} />
  </div>
}

/** Sessions that belong to one room. Its members plan them. */
export function RoomSessions({ room, canPlan }: { room: { id: string; name: string }; canPlan: boolean }) {
  const { language } = useI18n()
  const t = groupCopy[language]
  const { data, error, mutate } = useGroupList(room.id)
  const now = useNow(data?.offset ?? 0)
  const planning = usePlanning()
  const current = data?.sessions.filter(session => worthShowing(session, now)) ?? []
  return <section className={`community-panel ${styles.roomPanel}`} data-no-translate lang={language}>
    <header className="community-panel-heading">
      <div><h2>{t.title}</h2><p>{canPlan ? t.planHint : t.pitch}</p></div>
      {canPlan && <button type="button" className="community-button community-button-primary" onClick={planning.start}><CalendarPlus size={16} aria-hidden="true" />{t.plan}</button>}
    </header>
    {!data ? <Status failed={!!error} retry={() => void mutate()} />
      : current.length ? <ul className={styles.rows}>{current.map(session => <SessionRow key={session.id} session={session} now={now} t={t} language={language} showRoom={false} />)}</ul>
        : <p className="community-muted">{t.none}</p>}
    <PlanDialog open={planning.open} onClose={planning.close} room={room} t={t} />
  </section>
}
