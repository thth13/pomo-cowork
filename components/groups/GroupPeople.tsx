'use client'

import { phaseAt, sessionEnd, standing } from '@/lib/groups/schedule'
import type { GroupSession } from '@/lib/groups/types'
import { clockTime, countdown, dayAndTime, type GroupCopy, type Language } from './copy'
import CopyLink from './CopyLink'
import { Faces, Roster } from './Roster'
import { me, useGroupAction, useNow, usePresence } from './useGroups'
import styles from './groups.module.css'

/** Takes the place of the active sessions while a group's room is open: when it starts and who is in it. */
export default function GroupPeople({ session, offset, t, language, collapsed = false }: {
  session: GroupSession
  offset: number
  t: GroupCopy
  language: Language
  /** The sidebar is folded to a narrow rail. */
  collapsed?: boolean
}) {
  const now = useNow(offset)
  const { present } = usePresence()
  const { act, saving, error } = useGroupAction()
  const { plan } = session
  const mine = me(session)
  const { phase, round, end } = phaseAt(plan, now)
  const here = present(session, now)
  const before = phase === 'waiting'
  const left = countdown((before ? plan.startsAt : end) - now, language)

  if (collapsed) return <div className={styles.rail} title={before ? t.whoIsComing : t.whoIsHere}><Faces members={here} size={36} max={6} /></div>

  return <div className={`focus-page-community ${styles.peoplePanel}`} data-no-translate lang={language}>
    <div className="coworker-strip-heading">
      <h2 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">{before ? t.whoIsComing : t.whoIsHere}</h2>
    </div>
    <section className={styles.peopleCard} aria-label={session.title ?? t.session}>
      <header>
        <h3>{session.title ?? t.session}</h3>
        <p>{dayAndTime(plan.startsAt, now, language)} – {clockTime(sessionEnd(plan), language)}</p>
        <p className={styles.peopleState}>{phase === 'complete' ? t.complete
          : <><span>{before ? t.waiting : `${phase === 'break' ? t.rest : t.focus}${plan.rounds > 1 ? ` · ${t.round(round, plan.rounds)}` : ''}`}</span>
            <strong>{left}</strong></>}</p>
      </header>
      <Roster session={session} now={now} t={t} language={language} />
      {phase !== 'complete' && <footer>
        {here.length < 2 && <p>{t.inviteHint}</p>}
        <CopyLink id={session.id} t={t} className={styles.copyLink} />
        {mine && standing(plan, mine, now) === 'waiting' && <button type="button" className={styles.cancelPlace} disabled={saving}
          onClick={() => void act(session, { action: 'leave' })}>{t.cancelPlace}</button>}
        {error && <p role="alert" className={styles.problem}>{t.errors[error]}</p>}
      </footer>}
    </section>
  </div>
}
