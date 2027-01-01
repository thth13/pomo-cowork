'use client'

import Link from 'next/link'
import { ArrowRight, Check } from 'lucide-react'
import { checkInRound, closesAt, opensAt, roundStart, standing } from '@/lib/groups/schedule'
import type { GroupAction, GroupSession } from '@/lib/groups/types'
import { useTimerStore } from '@/store/useTimerStore'
import { clockTime, countdown, dayAndTime, type GroupCopy, type Language } from './copy'
import CopyLink from './CopyLink'
import { Faces } from './Roster'
import { me, useNow, usePresence } from './useGroups'
import styles from './groups.module.css'

/** What a member holds: first the ticket, then the door. */
export default function GroupInvite({ session, offset, t, language, act, saving, error, floating = false, onOpen }: {
  session: GroupSession
  offset: number
  t: GroupCopy
  language: Language
  act: (session: GroupSession, action: GroupAction) => Promise<boolean>
  saving: boolean
  error?: string
  floating?: boolean
  /** Opens the session's room in place of the personal timer. */
  onOpen?: () => void
}) {
  const now = useNow(offset)
  const { present } = usePresence()
  const timing = useTimerStore(state => state.currentSession !== null)
  const { plan } = session
  const mine = me(session)
  if (!mine) return null
  const state = standing(plan, mine, now)
  const due = checkInRound(plan, mine, now)
  const here = present(session, now)
  const start = roundStart(plan, due ?? mine.first)

  return <section className={styles.invite} data-floating={floating || undefined} data-due={due !== null || undefined}
    aria-label={session.title ?? t.session} data-no-translate lang={language}>
    <div className={styles.inviteRow}>
      <div className={styles.inviteCopy}>
        {due !== null ? <div role="alert">
          <h2>{now < start ? t.doorOpen : t.started}</h2>
          <p>{now < start ? t.waiting : t.lastCall} <strong>{countdown((now < start ? start : closesAt(plan, due)) - now, language)}</strong></p>
        </div> : state === 'waiting' ? <>
          <h2><Check size={17} aria-hidden="true" />{t.youAreIn(dayAndTime(start, now, language))}</h2>
          <p>{t.callAt(clockTime(opensAt(plan, mine.first), language))}</p>
        </> : <>
          <h2>{session.title ?? t.session}</h2>
          <p>{state === 'in' && now < plan.startsAt ? <>{t.waiting} <strong>{countdown(plan.startsAt - now, language)}</strong></> : t.standing[state]}</p>
        </>}
      </div>
      {due !== null && <button type="button" className={styles.primary} disabled={saving} onClick={() => void act(session, { action: 'check-in' })}>
        <Check size={17} aria-hidden="true" />{t.here}
      </button>}
    </div>
    {onOpen && state === 'waiting' && due === null && !timing && <button type="button" className={styles.openRoom} onClick={onOpen}>{t.openRoom}<ArrowRight size={15} aria-hidden="true" /></button>}
    {due !== null && timing && <p className={styles.note}>{t.timerStops}</p>}
    {error && <p className={styles.problem} role="alert">{error}</p>}
    <div className={styles.inviteFoot}>
      <Faces members={here} size={24} />
      <Link href={`/sessions/${session.id}`} prefetch={false}>{here.length === 1 ? t.onlyYou : now >= plan.startsAt ? t.focusing(here.length) : t.joined(here.length)}</Link>
      {due === null && !floating && <CopyLink id={session.id} t={t} />}
      {state === 'waiting' && <button type="button" disabled={saving} onClick={() => void act(session, { action: 'leave' })}>{t.cancelPlace}</button>}
    </div>
  </section>
}
