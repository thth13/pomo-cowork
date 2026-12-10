'use client'

import { useState, type ReactNode } from 'react'
import {
  Activity, ArrowRight, BarChart3, CalendarCheck, Clock3, Flame, Hourglass,
  LockKeyhole, Sparkles, Target, Timer, TrendingUp, Trophy, type LucideIcon,
} from 'lucide-react'
import { useDailyGoal } from '@/hooks/useDailyGoal'
import { useTodayStats } from '@/hooks/useTodayStats'
import { overviewPeriods, type OverviewPeriod, type OverviewPreset, type OverviewRange, type PeriodOverview, type CustomOverviewData } from '@/lib/focusOverview'
import { calendarDate, shiftDate, shiftMonth } from '@/lib/calendar'
import { useCustomOverview } from '@/hooks/useStatistics'
import type { ReportRange } from '@/lib/timeReport'
import ReportDateFilter from './ReportDateFilter'
import type { DashboardStatisticsData } from '@/lib/statistics'
import { dailyGoalCopy } from '@/lib/i18n/dailyGoal'
import { timeLabel, useStatisticsCopy } from './shared'
import OverviewChart, { type ChartKind, type ChartPoint } from './OverviewChart'
import styles from './FocusOverview.module.css'

function Metric({ title, icon: Icon, tone, value, kind, points, columns, legend, note, unlock }: {
  title: string; icon: LucideIcon; tone: string; value: string; kind: ChartKind; points: ChartPoint[]; note: ReactNode
  columns?: number
  legend?: ReactNode
  unlock?: { action: () => void; label: string }
}) {
  const Mark = unlock ? LockKeyhole : Icon
  const content = <>
    <span className={styles.label}>{title}<Mark size={16} aria-hidden="true" /></span>
    <strong className={styles.value} aria-hidden={unlock ? true : undefined}>{value}</strong>
    <OverviewChart title={title} kind={kind} points={points} columns={columns} locked={unlock?.label} />
    {legend}
    <span className={styles.note}>{note}{unlock && <ArrowRight size={13} aria-hidden="true" />}</span>
  </>
  if (unlock) return <button type="button" className={styles.metric} data-tone={tone} onClick={unlock.action}
    aria-label={`${title} · ${unlock.label}`}>{content}</button>
  return <div className={kind === 'heatmap' ? `${styles.metric} insight-map` : styles.metric} data-tone={tone}>{content}</div>
}

function SessionsMetric({ stats, period }: { stats: PeriodOverview; period: OverviewPeriod }) {
  const { copy, date, number } = useStatisticsCopy()
  const text = copy.overview
  const { sessionActivity: cells, activityUnit } = stats
  let columns = 12
  if (activityUnit === 'week' || (activityUnit === 'day' && cells.length <= 7)) columns = Math.min(7, cells.length)
  else if (activityUnit === 'day') columns = Math.ceil(cells.length / 2)
  const points = cells.map(({ from, to, completed: count }, i) => {
    let label: string
    if (activityUnit === 'hour') label = hourLabel(i)
    else if (activityUnit === 'month' && from.endsWith('-01') && to === shiftDate(shiftMonth(from, 1), -1)) label = date(from, { month: 'long', year: 'numeric' })
    else if (from === to) label = date(from, { weekday: 'long', month: 'short', day: 'numeric' })
    else label = `${date(from, { dateStyle: 'medium' })} – ${date(to, { dateStyle: 'medium' })}`
    return { label, detail: `${number(count)} ${count === 1 ? text.session : copy.sessions}`, value: count }
  })
  const legend = <span className={`insight-map-legend ${styles.heatLegend}`}>
    <span>{copy.less}</span>{[0, 1, 2, 3, 4].map(level => <i key={level} data-level={level} aria-hidden="true" />)}<span>{copy.more}</span>
  </span>
  return <Metric title={`${text.sessions} · ${text.periods[period]}`} icon={Hourglass} tone="green" value={number(stats.completed)}
    kind="heatmap" points={points} columns={columns} legend={legend} note={text.activityUnit[activityUnit]} />
}

function GoalMetric() {
  const { copy, language, duration, number } = useStatisticsCopy()
  const text = copy.overview
  const { goal, isLoaded, error: storageError } = useDailyGoal()
  const { data, error, refresh } = useTodayStats(Boolean(goal))
  const progress = data?.currentUser
  const target = goal ? goal.value * (goal.type === 'time' ? 60 : 1) : 0
  const current = goal?.type === 'time' ? progress?.focusMinutes : progress?.pomodoros
  const fraction = current != null && target ? Math.min(1, current / target) : null
  let note: ReactNode = isLoaded ? text.noGoal : copy.loading
  if (storageError) note = text.unavailable
  else if (goal && current != null) {
    note = goal.type === 'time' ? `${duration(current)} ${text.of} ${duration(target)}`
      : `${number(current)} ${text.of} ${number(target)} ${dailyGoalCopy[language].sessions}`
  } else if (goal) {
    note = error ? <button type="button" className={styles.retry} onClick={() => void refresh().catch(() => undefined)}>{copy.retry}</button> : dailyGoalCopy[language].loading
  }
  const goalPoints = Array.from({ length: 10 }, (_, i) => {
    const threshold = (i + 1) * target / 10
    const amount = goal?.type === 'time' ? duration(threshold) : `${number(Math.ceil(threshold))} ${dailyGoalCopy[language].sessions}`
    const progressNote = fraction === null ? (goal || storageError ? text.unavailable : text.noGoal)
      : `${amount} · ${(current ?? 0) >= threshold ? text.reached : text.pending}`
    return { label: `${(i + 1) * 10}% · ${text.goal}`, detail: progressNote, value: Math.max(0, Math.min(1, (fraction ?? 0) * 10 - i)) }
  })
  return <Metric title={text.goal} icon={Target} tone="teal" value={fraction === null ? '—' : `${Math.floor(fraction * 100)}%`} note={note} kind="segments" points={goalPoints} />
}

// Decorative silhouettes appear only on locked cards, never as measured values.
const previewBars = [2, 4, 3, 6, 4, 5, 3]
const previewHours = [1, 2, 3, 5, 7, 6, 4, 2, 1, 1]
const previewPoints = (values: number[]) => values.map(value => ({ value, label: '', detail: '' }))
const hourLabel = (i: number) => `${timeLabel(i)}–${timeLabel(i + 1)}`

function OverviewMetrics({ stats, period, timezone, currentStreak, bestStreak, streakDays, longestToday, onUpgrade }: CustomOverviewData & {
  period: OverviewPeriod; timezone: string; onUpgrade?: () => void
}) {
  const { copy, date, locale, duration, number } = useStatisticsCopy()
  const text = copy.overview
  const insights = stats.insights
  const singleDay = stats.activityUnit === 'hour'
  const unlock = onUpgrade ? { action: onUpgrade, label: copy.unlockTitle } : undefined
  const days = (count: number) => `${number(count)} ${count === 1 ? text.day : copy.days}`
  const percent = stats.change === null ? '—' : `${stats.change > 0 ? '+' : ''}${number(stats.change)}%`
  const comparison = stats.change === null ? text.noBaseline : `${percent} ${text.versus[period]}`
  const longest = longestToday
  const best = stats.bestDay
  const dateFormat = { month: 'short', day: 'numeric', year: 'numeric' } as const
  const labels = stats.buckets.map((bucket, i) => {
    if (singleDay) return hourLabel(i)
    if (bucket.from === bucket.to) return date(bucket.from, dateFormat)
    return `${date(bucket.from, dateFormat)} – ${date(bucket.to, dateFormat)}`
  })
  const metricPoints = (values: (number | null)[], format: (value: number) => string, empty: string = text.noSessions): ChartPoint[] =>
    values.map((value, i) => ({ label: labels[i], value, detail: value === null ? empty : format(value) }))
  const focusPoints = metricPoints(stats.buckets.map(b => b.minutes), duration)
  const scorePoints = Array.from({ length: 20 }, (_, i) => {
    const earned = Math.max(0, Math.min(5, (insights?.score ?? 0) - i * 5))
    return { label: `${i * 5 + 1}–${(i + 1) * 5} · ${copy.focusScore}`, detail: `${earned} / 5 ${text.points}`, value: earned / 5 }
  })
  const peakPoints = insights?.hours.map((value, i) => ({ label: hourLabel(i), detail: duration(value), value }))
  const bestValue = singleDay ? longest?.minutes : best?.minutes
  const bestNote = singleDay && longest
    ? `${text.started} ${new Date(longest.start).toLocaleTimeString(locale, { timeZone: timezone, hour: 'numeric', minute: '2-digit' })}`
    : best && !singleDay ? date(best.date, { weekday: 'long', month: 'short', day: 'numeric' }) : text.noSessions
  return <>
    <div key={period} className={styles.grid}>
      <Metric title={text.focus} icon={Timer} tone="sage" value={duration(stats.minutes)} note={period === 'all' ? copy.allTime : comparison}
        kind="bars" points={focusPoints} />
      <Metric title={text.streak} icon={Flame} tone="tomato" value={days(currentStreak)} note={`${text.best} · ${days(bestStreak)}`}
        kind="streak" points={streakDays.map(day => ({ label: date(day.date, dateFormat), tick: date(day.date, { weekday: 'narrow' }),
          value: day.minutes, detail: duration(day.minutes) }))} />
      <SessionsMetric stats={stats} period={period} />
      {period === 'today' ? <GoalMetric /> : <Metric title={copy.activeDays} icon={CalendarCheck} tone="teal"
        value={`${number(stats.activeDays)} / ${number(stats.dayCount)}`} note={text.active} kind="segments"
        points={stats.buckets.map((b, i) => ({ label: labels[i], value: b.activeDays / b.days,
          detail: `${text.active} · ${number(b.activeDays)} / ${number(b.days)}` }))} />}
      <Metric title={singleDay ? copy.longestSession : copy.bestDay} icon={Trophy} tone="gold"
        value={bestValue == null ? '—' : duration(bestValue)} note={bestNote}
        kind="line" points={metricPoints(stats.buckets.map(b => b.bestMinutes), duration)} />
      <Metric title={copy.focusScore} icon={Activity} tone="lavender" value={insights ? `${number(insights.score)} / 100` : '•• / 100'}
        note={unlock ? copy.unlockTitle : text.score} unlock={unlock} kind="segments" points={scorePoints} />
    </div>
    <header className={styles.deeper}><h2>{text.deeper}</h2><span><Sparkles size={13} aria-hidden="true" />Pro</span></header>
    <div key={`insights-${period}`} className={`${styles.grid} ${styles.secondary}`}>
      <Metric title={singleDay ? copy.averageSession : text.averageDay} icon={Clock3} tone="neutral" unlock={unlock}
        value={insights ? insights.average === null ? '—' : duration(insights.average) : '•• min'} note={singleDay ? text.averageSessionNote : text.averageDayNote}
        kind="bars" points={insights ? metricPoints(insights.averages, duration) : previewPoints(previewBars)} />
      <Metric title={text.peak} icon={Clock3} tone="teal" unlock={unlock} note={text.peakNote}
        value={insights ? insights.peak === null ? '—' : `${timeLabel(insights.peak)}–${timeLabel((insights.peak + 2) % 24)}` : '••:•• – ••:••'}
        kind="bars" points={peakPoints ?? previewPoints(previewHours)} />
      <Metric title={text.growth} icon={TrendingUp} tone="olive" unlock={unlock} value={insights ? percent : '•• %'}
        note={!unlock && stats.change === null ? text.noBaseline : text.versus[period]} kind="growth"
        points={insights ? metricPoints(insights.changes, v => `${v > 0 ? '+' : ''}${number(v)}% ${text.versus[period]}`, text.noBaseline) : previewPoints(previewBars)} />
    </div>
    {onUpgrade && <div className={styles.upgrade}>
      <Sparkles size={19} aria-hidden="true" /><div><strong>{text.upgrade}</strong><p>{text.upgradeNote}</p></div>
      <button type="button" className="insight-button insight-button-primary" onClick={onUpgrade}>{copy.proAction}<ArrowRight size={14} aria-hidden="true" /></button>
    </div>}
  </>
}

function pickerRange(from: string, to: string): ReportRange {
  return { from: new Date(from + 'T00:00:00'), to: new Date(to + 'T00:00:00'), unit: 'custom' }
}

export default function FocusOverview({ data, onUpgrade }: { data: DashboardStatisticsData; onUpgrade: () => void }) {
  const { copy } = useStatisticsCopy()
  const text = copy.overview
  const [selection, setSelection] = useState<OverviewPreset | OverviewRange>('today')
  const pro = data.access === 'pro'
  const selected = pro ? selection : 'today'
  const customRange = typeof selected === 'object' ? selected : null
  const period = typeof selected === 'string' ? selected : 'custom'
  const { overview } = data
  const { data: custom, error, mutate } = useCustomOverview(customRange, data.timezone)
  const presetStats = overview.periods[period] ?? overview.periods.today
  const range = customRange ?? { from: presetStats.start, to: presetStats.end }
  const presets = overviewPeriods.flatMap(key => {
    const stats = overview.periods[key]
    return stats ? [{ label: text.presetLabels[key], range: pickerRange(stats.start, stats.end), onSelect: () => setSelection(key) }] : []
  })
  function chooseDates(next: ReportRange) {
    const from = calendarDate(next.from), to = calendarDate(next.to)
    const match = overviewPeriods.find(key => overview.periods[key]?.start === from && overview.periods[key]?.end === to)
    setSelection(match ?? { from, to })
  }
  const denied = error?.status === 403 || error?.status === 401
  const snapshot = customRange ? (denied ? undefined : custom) : { ...overview, stats: presetStats, currentStreak: data.summary.currentStreak }

  return <section className={`insight-panel ${styles.overview}`} aria-labelledby="focus-overview-title">
    <header className={styles.heading}>
      <div><h1 id="focus-overview-title">{text.title}</h1>
        <ReportDateFilter range={pickerRange(range.from, range.to)} presets={presets} latestDate={new Date(data.today + 'T00:00:00')}
          onChange={chooseDates} onUpgrade={pro ? undefined : onUpgrade} />
      </div>
      <BarChart3 size={22} strokeWidth={1.6} aria-hidden="true" />
    </header>
    <div className={styles.periods} role="group" aria-label={text.period}>
      {overviewPeriods.map(key => {
        const locked = !pro && key !== 'today'
        return <button type="button" key={key} aria-pressed={period === key} onClick={() => locked ? onUpgrade() : setSelection(key)}
          aria-label={locked ? `${text.periods[key]} · ${copy.unlockTitle}` : undefined}>{text.periods[key]}</button>
      })}
    </div>
    {customRange && error && <div className="insight-refresh-error" role="alert">
      {error.status === 403 ? copy.unlockTitle : snapshot ? copy.refreshingError : copy.error}
      <button type="button" className="insight-text-link" onClick={error.status === 403 ? onUpgrade : () => void mutate()}>
        {error.status === 403 ? copy.proAction : copy.retry}
      </button>
    </div>}
    {snapshot ? <OverviewMetrics key={`${period}-${range.from}-${range.to}`} {...snapshot} period={period} timezone={data.timezone}
      onUpgrade={pro ? undefined : onUpgrade} /> : !error && <p className="report-status" role="status">{copy.loading}</p>}
  </section>
}
