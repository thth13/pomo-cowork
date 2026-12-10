'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { addDays, subDays } from 'date-fns'
import { ChevronRight, TrendingUp } from 'lucide-react'
import DailyStoryButton from './DailyStoryButton'
import { useStatisticsCopy } from '@/components/statistics/shared'
import { useI18n } from '@/components/I18nProvider'
import { calendarDate } from '@/lib/calendar'
import { gardenCopy } from '@/lib/i18n/garden'
import { useAuthStore } from '@/store/useAuthStore'
import styles from './WorkspaceStats.module.css'

interface HistorySession {
  id: string
  type: string
  task: string
  projectName: string | null
  startedAt: string
  attributedAt: string
  minutes: number
}

const labels = {
  en: { period: 'Last 7 days', recent: 'Recent days', yesterday: 'Yesterday', focus: 'Focus', empty: 'No sessions in the last 7 days.', guest: 'Create an account to see your focus history.', fullStatistics: 'View full statistics' },
  es: { period: 'Últimos 7 días', recent: 'Días recientes', yesterday: 'Ayer', focus: 'Enfoque', empty: 'No hay sesiones en los últimos 7 días.', guest: 'Crea una cuenta para ver tu historial de enfoque.', fullStatistics: 'Ver todas las estadísticas' },
}

const isFocus = (type: string) => type === 'WORK' || type === 'TIME_TRACKING'

function Placeholder({ width, height = '1em' }: { width: string; height?: string }) {
  return <span aria-hidden="true" className={styles.placeholder} style={{ width, height }} />
}

function HistorySkeleton() {
  return <div aria-hidden="true" className={styles.historySkeleton}>
    {[true, false].map(expanded => <div key={String(expanded)} className={styles.day}>
      <div className={styles.dayButton}>
        <ChevronRight size={14} style={{ transform: expanded ? 'rotate(90deg)' : undefined }} />
        <Placeholder width="5em" />
        <Placeholder width="3em" />
      </div>
      {expanded && <ul className={styles.sessions}>
        {['70%', '55%'].map(width => <li key={width}>
          <span className={styles.startTime}><Placeholder width="4em" /></span>
          <span className={styles.sessionInfo}><Placeholder width={width} /><Placeholder width="35%" height=".7em" /></span>
          <span className={styles.sessionDuration}><Placeholder width="3em" /></span>
        </li>)}
      </ul>}
    </div>)}
  </div>
}

export default function WorkspaceStats() {
  const { copy, locale, language, duration, date } = useStatisticsCopy()
  const { t } = useI18n()
  const text = labels[language]
  const token = useAuthStore(state => state.token)
  const [today, setToday] = useState(() => calendarDate(new Date()))
  const [expanded, setExpanded] = useState<string | null>()
  const midnight = new Date(`${today}T00:00:00`)
  const yesterday = calendarDate(subDays(midnight, 1))
  const start = subDays(midnight, 6).toISOString()
  const end = addDays(midnight, 1).toISOString()
  const key = token ? ['/api/sessions/week', token, start, end] as const : null
  const { data, error, mutate } = useSWR<HistorySession[]>(key, async ([url, auth, from, to]: readonly string[]) => {
    const params = new URLSearchParams({ start: from, end: to })
    const response = await fetch(`${url}?${params}`, { headers: { Authorization: `Bearer ${auth}` }, cache: 'no-store' })
    if (!response.ok) throw new Error('Unable to load session history')
    return response.json()
  }, { shouldRetryOnError: false, refreshInterval: 300_000 })

  useEffect(() => {
    const syncDay = () => setToday(calendarDate(new Date()))
    const refresh = () => { syncDay(); void mutate() }
    const timeout = window.setTimeout(syncDay, Math.max(0, Date.parse(end) - Date.now()) + 50)
    window.addEventListener('session-completed', refresh)
    window.addEventListener('focus', syncDay)
    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener('session-completed', refresh)
      window.removeEventListener('focus', syncDay)
    }
  }, [end, mutate])

  const { week, todayMinutes, todayFocusSessions } = useMemo(() => {
    const dayStart = new Date(`${today}T00:00:00`)
    const week = Array.from({ length: 7 }, (_, i) => ({
      key: calendarDate(subDays(dayStart, 6 - i)), minutes: 0, sessions: [] as HistorySession[],
    }))
    const byDate = new Map(week.map(day => [day.key, day] as const))
    for (const session of data ?? []) {
      const day = byDate.get(calendarDate(new Date(session.attributedAt)))
      if (!day) continue
      day.sessions.push(session)
      if (isFocus(session.type)) day.minutes += session.minutes
    }
    const todayStats = byDate.get(today)
    return {
      week,
      todayMinutes: todayStats?.minutes ?? 0,
      todayFocusSessions: todayStats?.sessions.filter(session => isFocus(session.type)) ?? [],
    }
  }, [today, data])

  const fullStatisticsLink = <Link href="/statistics" prefetch={false} className={styles.fullStatistics} data-no-translate>
    <TrendingUp size={16} aria-hidden="true" />
    <span>{text.fullStatistics}</span>
    <ChevronRight size={14} aria-hidden="true" />
  </Link>

  if (!token) return <div className={styles.week} data-no-translate>
    <div className={styles.notice}>
      <p>{text.guest}</p>
      <button onClick={() => window.dispatchEvent(new Event('pomo:open-registration'))}>{gardenCopy[language].guestSignup.action}</button>
    </div>
    {fullStatisticsLink}
  </div>

  const failure = error ? <div className={styles.notice} role="status">
    <p>{data ? copy.refreshingError : copy.error}</p>
    <button onClick={() => void mutate()}>{copy.retry}</button>
  </div> : null
  if (!data && failure) return <div className={styles.week}>
    {failure}
    {fullStatisticsLink}
  </div>

  const total = week.reduce((sum, day) => sum + day.minutes, 0)
  const peak = Math.max(1, ...week.map(day => day.minutes))
  const recent = week.filter(day => day.sessions.length).reverse()
  const openDay = expanded === undefined ? recent[0]?.key : expanded
  const relativeDayLabels = { [today]: copy.today, [yesterday]: text.yesterday }
  const clock = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' })

  return <div className={styles.panel} data-no-translate>
    {failure}
    {!data && <span className="sr-only" role="status">{copy.loading}</span>}
    <section className={styles.week} aria-label={text.period}>
      <div className={styles.heading}><h2>{copy.focusTime}</h2><span>{text.period}</span></div>
      <div className={styles.totals}>
        <p className={styles.total}>{data ? duration(total) : <Placeholder width="3.2em" height=".85em" />}</p>
        <div className={styles.today}>
          <span>{copy.today} <strong>{data ? duration(todayMinutes) : <Placeholder width="3em" />}</strong></span>
          {data ? <DailyStoryButton dateKey={today} sessions={todayFocusSessions} /> : <Placeholder width="1.3em" height="1.3em" />}
        </div>
      </div>
      <ul className={styles.chart}>
        {week.map((day, index) => <li key={day.key} data-today={day.key === today} tabIndex={data ? 0 : undefined} aria-hidden={data ? undefined : true}>
          <span className="sr-only">{date(day.key, { weekday: 'long', month: 'short', day: 'numeric' })} · {duration(day.minutes)}</span>
          <span className={styles.track} aria-hidden="true">
            {!data ? <Placeholder width="100%" height={['42%', '65%', '48%', '80%', '58%', '92%', '52%'][index]} /> : <span className={styles.bar} style={{ height: day.minutes ? `max(3px, ${100 * day.minutes / peak}%)` : '1px' }} data-empty={!day.minutes}>
              <span className={styles.tooltip}>{date(day.key)} · {duration(day.minutes)}</span>
            </span>}
          </span>
          <span aria-hidden="true">{date(day.key, { weekday: 'short' })}</span>
        </li>)}
      </ul>
      {fullStatisticsLink}
    </section>
    <section className={styles.history} aria-label={text.recent}>
      <h2>{text.recent}</h2>
      {!data && <HistorySkeleton />}
      {data && !recent.length && <p className={styles.empty}>{text.empty}</p>}
      {recent.map(day => {
        const open = day.key === openDay
        const dayLabel = relativeDayLabels[day.key] ?? date(day.key, { weekday: 'short', month: 'short', day: 'numeric' })
        return <div className={styles.day} key={day.key}>
          <button className={styles.dayButton} type="button" aria-expanded={open} aria-controls={`stats-day-${day.key}`} onClick={() => setExpanded(open ? null : day.key)}>
            <ChevronRight size={14} aria-hidden="true" />
            <strong className={styles.dayDate}>{dayLabel}</strong>
            <strong>{duration(day.minutes)}</strong>
          </button>
          <ul id={`stats-day-${day.key}`} className={styles.sessions} hidden={!open}>
            {open && day.sessions.map(session => {
              const focus = isFocus(session.type)
              const kind = session.type === 'TIME_TRACKING' ? t.activeSessions.timeTracking : focus ? text.focus
                : session.type === 'LONG_BREAK' ? t.activeSessions.longBreak : t.activeSessions.shortBreak
              const name = focus ? session.task.trim() || session.projectName || kind : kind
              const project = focus && session.projectName !== name ? session.projectName : null
              const detail = project || (name !== kind ? kind : null)
              return <li key={session.id}>
                <time className={styles.startTime} dateTime={session.startedAt}>{clock.format(new Date(session.startedAt))}</time>
                <span className={styles.sessionInfo}>
                  <strong>{name}</strong>
                  {detail && <small>{detail}</small>}
                </span>
                <span className={styles.sessionDuration}>{duration(session.minutes)}</span>
              </li>
            })}
          </ul>
        </div>
      })}
    </section>
  </div>
}
