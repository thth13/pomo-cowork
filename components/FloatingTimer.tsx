'use client'

import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { useI18n } from './I18nProvider'
import { leaderboardCopy } from '@/lib/i18n/leaderboard'
import TimerStyleFace from './TimerStyleFace'
import { useAppearanceStore } from '@/store/useAppearanceStore'
import { TimerActions, type TimerActionsProps } from './TimerControls'
import styles from './FloatingTimer.module.css'

interface FloatingTimerProps {
  actions: TimerActionsProps
  progress: number | null
  formattedTime: string
  sessionLabel: string
  href: string
}

export default function FloatingTimer({ actions, progress, formattedTime, sessionLabel, href }: FloatingTimerProps) {
  const { t, language } = useI18n()
  const timerStyle = useAppearanceStore(state => state.timerStyle)
  const timerFont = useAppearanceStore(state => state.timerFont)
  const busy = actions.isStarting || actions.isStopping || actions.isPausing || actions.isResuming
  const backLabel = leaderboardCopy[language].backToTimer

  return (
    <aside className={styles.timer} data-floating-timer aria-label={sessionLabel} data-no-translate="true" aria-busy={busy}>
      <Link href={href} className={styles.display} aria-label={`${backLabel}: ${formattedTime}`} title={backLabel}>
        <span className={styles.label}>{actions.isPaused ? t.activeSessions.paused : sessionLabel}</span>
        <span className={styles.time} data-timer-font={timerFont} data-timer-style={timerStyle} role="timer" aria-live="off">
          {timerStyle === 'progress-bar' ? formattedTime :
            <TimerStyleFace moving={!actions.isPaused} style={timerStyle} time={formattedTime} progress={progress} label={sessionLabel} />}
        </span>
        <ArrowUpRight size={14} aria-hidden="true" className={styles.arrow} />
      </Link>
      {actions.currentSession && <TimerActions {...actions} presentation="inline" />}
    </aside>
  )
}
