'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, RefreshCw } from 'lucide-react'
import { Portrait } from '@/components/friends/Portrait'
import { duration, groupCopy } from '@/components/groups/copy'
import { useGroupHistory } from '@/components/groups/useGroups'
import { userProfileHref } from '@/lib/userProfile'
import { SectionHeading, useStatisticsCopy } from './shared'
import styles from './Together.module.css'

/** Dots above your own before the rest become a number. */
const DOTS = 5

/** With whom a person focuses in group sessions. Free, because it is the reason to come back to them. */
export default function Together() {
  const { language, locale, number } = useStatisticsCopy()
  const t = groupCopy[language].stats
  const { history, error, retry } = useGroupHistory()
  const [selected, setSelected] = useState<string>()
  const heading = <SectionHeading title={t.title} caption={t.caption} />

  if (!history) return <section className="insight-panel">{heading}
    {error ? <p className={styles.empty} role="alert">{t.error}
      <button type="button" className="insight-text-link" onClick={retry}>{groupCopy[language].retry}<RefreshCw size={14} aria-hidden="true" /></button></p>
      : <p className="report-status" role="status">{t.loading}</p>}
  </section>
  if (!history.sessions) return <section className="insight-panel">{heading}
    <p className={styles.empty}>{t.empty}<Link href="/sessions" className="insight-text-link">{t.find}<ArrowUpRight size={15} aria-hidden="true" /></Link></p>
  </section>

  const { recent, companions, days } = history
  const shown = recent.find(session => session.id === selected) ?? recent[recent.length - 1]
  const date = (at: number) => new Date(at).toLocaleString(locale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  const unnamed = shown.others - shown.names.length
  return <section className="insight-panel">
    {heading}
    <dl className={styles.totals}>
      <div><dt>{t.time}</dt><dd>{duration(history.ms, language)}</dd></div>
      <div><dt>{t.sessions}</dt><dd>{number(history.sessions)}</dd></div>
      <div><dt>{t.people}</dt><dd>{number(history.people)}</dd></div>
    </dl>
    <div className={styles.columns} data-single={!companions.length || undefined}>
      <div>
        <h3>{t.recent}</h3>
        <p className={styles.key}>{t.key}</p>
        <ol className={styles.ribbon}>{recent.map(session => <li key={session.id}>
          <button type="button" aria-pressed={session.id === shown.id} onClick={() => setSelected(session.id)}
            aria-label={`${date(session.startsAt)}, ${duration(session.ms, language)}, ${session.others ? t.company(session.others) : t.alone}`}>
            {session.others > DOTS && <small>+{session.others - DOTS}</small>}
            {Array.from({ length: Math.min(DOTS, session.others) }, (_, index) => <i key={index} />)}
            <i data-me />
          </button>
        </li>)}</ol>
        <p className={styles.readout} aria-live="polite">
          <strong>{date(shown.startsAt)} · {duration(shown.ms, language)}</strong>
          {shown.title && <span>{shown.title}</span>}
          <span>{!shown.others ? t.alone : shown.names.length
            ? [...shown.names, unnamed > 0 ? t.more(unnamed) : ''].filter(Boolean).join(', ') : t.company(shown.others)}</span>
        </p>
      </div>
      {companions.length > 0 && <div>
        <h3>{t.companions}</h3>
        <ol className={styles.companions}>{companions.map(person => <li key={person.id}>
          <Portrait person={person} size={32} />
          <span><Link href={userProfileHref(person)} prefetch={false}>{person.displayName?.trim() || person.username}</Link><small>{t.times(person.sessions)}</small></span>
          <strong>{duration(person.ms, language)}</strong>
        </li>)}</ol>
      </div>}
    </div>
    {days && <p className={styles.days}>{t.days(duration(days.group * 60_000, language), duration(days.other * 60_000, language))}</p>}
  </section>
}
