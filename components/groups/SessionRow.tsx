import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { phaseAt, totalMinutes } from '@/lib/groups/schedule'
import type { GroupSession } from '@/lib/groups/types'
import { countdown, dayAndTime, duration, type GroupCopy, type Language } from './copy'
import { Faces, PeopleCount } from './Roster'
import { me, usePresence } from './useGroups'
import styles from './groups.module.css'

export const planLabel = ({ minutes, rounds }: { minutes: number; rounds: number }, t: GroupCopy) =>
  rounds > 1 ? t.roundsOf(rounds, minutes) : `${minutes} ${t.minutes}`

export default function SessionRow({ session, now, t, language, showRoom = true }: {
  session: GroupSession; now: number; t: GroupCopy; language: Language; showRoom?: boolean
}) {
  const { plan } = session
  const here = usePresence().present(session, now)
  const { phase, round } = phaseAt(plan, now)
  return <li className={styles.row}>
    <div className={styles.rowTime}>
      <strong>{dayAndTime(plan.startsAt, now, language)}</strong>
      <span>{phase === 'waiting' ? `${t.startsIn} ${countdown(plan.startsAt - now, language)}` : phase === 'complete' ? t.complete : t.round(round, plan.rounds)}</span>
    </div>
    <div className={styles.rowCopy}>
      <Link href={`/sessions/${session.id}`} prefetch={false}>{session.title ?? t.session}</Link>
      <span>{[duration(totalMinutes(plan) * 60_000, language), session.official ? t.official : showRoom && session.room?.name].filter(Boolean).join(' · ')}</span>
    </div>
    <div className={styles.rowPeople}>
      <PeopleCount count={here.length} label={phase === 'waiting' ? t.joined(here.length) : t.focusing(here.length)} />
      <Faces members={here} size={26} />
      {!here.length && phase === 'waiting' && <span>{t.first}</span>}
      {me(session) && <span className="community-badge">{t.you}</span>}
    </div>
    <ChevronRight size={16} aria-hidden="true" />
  </li>
}
