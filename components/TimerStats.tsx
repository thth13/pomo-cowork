'use client'

import { memo } from 'react'
import Link from 'next/link'
import { CheckCircle2, ChevronRight, Flame } from 'lucide-react'
import { useStatisticsCopy } from '@/components/statistics/shared'
import { useTimerStats } from '@/hooks/useTimerStats'
import styles from './TimerStats.module.css'

const labels = {
  en: {
    open: 'View full statistics',
    first: 'First day of focus',
    streak: (days: number) => `${days}-day streak`,
    toBest: (time: string) => `${time} to your personal best`,
    tied: 'Personal best tied',
    newBest: 'New personal best',
  },
  es: {
    open: 'Ver todas las estadísticas',
    first: 'Primer día de enfoque',
    streak: (days: number) => `Racha de ${days} ${days === 1 ? 'día' : 'días'}`,
    toBest: (time: string) => `${time} para tu récord`,
    tied: 'Récord igualado',
    newBest: 'Nuevo récord personal',
  },
}

export default memo(function TimerStats({ inline, paused }: { inline: boolean; paused: boolean }) {
  const { data, added, error } = useTimerStats(paused)
  const { copy, language, duration } = useStatisticsCopy()
  const text = labels[language]
  const today = data ? duration(data.minutes) : '—'
  const gain = added > 0 ? `+${duration(added)}` : ''
  const remaining = data ? data.best - data.minutes : 0
  const record = !data?.best ? text.first : remaining > 0
    ? text.toBest(duration(remaining))
    : remaining === 0 ? text.tied : text.newBest

  return (
    <div className={inline ? styles.inline : styles.slot} data-i18n-ignore>
      <Link href="/statistics" prefetch={false} className={styles.link} title={text.open}>
        <span className="sr-only">{text.open}. </span>
        {!data && error ? <span>{text.open}</span> : <span className={styles.line} key={added}>
          {gain && <span className={styles.gain}>
            <CheckCircle2 size={14} aria-hidden="true" />{gain}
          </span>}
          <span><span className={styles.label}>{copy.today}</span> <strong>{today}</strong></span>
          {gain
            ? <span className={styles.record}>{record}</span>
            : <span><Flame className={styles.flame} size={14} aria-hidden="true" />{data ? text.streak(data.streak) : '—'}</span>}
        </span>}
        <ChevronRight className={styles.arrow} size={13} aria-hidden="true" />
      </Link>
      <span className="sr-only" role="status">{gain && `${gain}. ${copy.today} ${today}. ${record}.`}</span>
    </div>
  )
})
