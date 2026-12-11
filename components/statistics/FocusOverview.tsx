'use client'

import { useState, type ReactNode } from 'react'
import {
  Activity, ArrowRight, CalendarCheck, Clock3, Flame, Hourglass,
  LockKeyhole, Minus, Sparkles, Target, Timer, TrendingDown, TrendingUp, Trophy, type LucideIcon,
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
  title: string; icon: LucideIcon; tone: string; value: ReactNode; kind: ChartKind; points: ChartPoint[]; note: ReactNode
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
  let columns = activityUnit === 'hour' ? 24 : 12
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

function ActiveDaysMetric({ stats }: { stats: PeriodOverview }) {
  const { copy, date, locale, number } = useStatisticsCopy()
  const { activeDays, dayCount, start, end } = stats
  const share = dayCount ? activeDays / dayCount : 0
  const percent = share.toLocaleString(locale, { style: 'percent', maximumFractionDigits: 0 })
  const note = copy.overview.activeDaysNote.replace('{percent}', percent)
  const format = { dateStyle: 'medium' } as const
  const range = start === end ? date(start, format) : `${date(start, format)} – ${date(end, format)}`
  return <Metric title={copy.activeDays} icon={CalendarCheck} tone="teal" kind="progress"
    value={<span className={styles.activeDaysValue}>
      <span>{number(activeDays)} <span className={styles.activeDaysTotal}>/ {number(dayCount)}</span></span>
      <span className={styles.activeDaysPercent}>{percent}</span>
    </span>}
    points={[{ label: range, detail: `${copy.activeDays} · ${number(activeDays)} / ${number(dayCount)} (${percent})`, value: share }]}
    note={note} />
}

function FocusGrowthMetric({ stats, unlock }: {
  stats: PeriodOverview; unlock?: { action: () => void; label: string }
}) {
  const { copy, locale, duration } = useStatisticsCopy()
  const text = copy.overview
  const labels = text.growthComparison
  if (unlock) return <Metric title={text.growth} icon={TrendingUp} tone="olive" unlock={unlock}
    value="•• %" kind="comparison" note={unlock.label} points={[
      { label: '', tick: labels.selected, detail: '••', value: 2 },
      { label: '', tick: labels.previous, detail: '••', value: 3 },
    ]} />

  const periods = stats.insights?.growthPeriods ?? []
  const dateFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  const shortFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' })
  const amount = (minutes: number) => minutes > 0 && minutes < 1 ? '<1 min' : duration(minutes)
  const points = periods.map(({ from, to, minutes }, index) => {
    const start = new Date(from), end = new Date(to)
    const dates = dateFormat.formatRange(start, end)
    const label = `${index === 0 ? labels.latest : labels.previous} · ${dates}`
    const tick = from.slice(0, 4) === stats.end.slice(0, 4) ? shortFormat.formatRange(start, end) : dates
    const detail = amount(minutes)
    return { label, tick, detail, value: minutes }
  })
  const [current, previous] = periods
  let note: string = text.noBaseline
  let Icon = Minus
  if (current && previous && stats.change != null) {
    const delta = current.minutes - previous.minutes
    Icon = delta > 0 ? TrendingUp : delta < 0 ? TrendingDown : Minus
    const difference = amount(Math.abs(delta))
    const template = delta > 0 ? labels.more : delta < 0 ? labels.less : labels.same
    note = template.replace('{duration}', difference)
  }
  const value = stats.change == null ? '—' : (stats.change / 100).toLocaleString(locale, { style: 'percent', signDisplay: 'exceptZero' })
  return <Metric title={text.growth} icon={Icon} tone="olive" kind="comparison" value={value} points={points} note={note} />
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
  const streakPoints = (stats.dailyFocus ?? streakDays).map(day => ({
    date: day.date,
    label: date(day.date, dateFormat),
    tick: stats.dailyFocus ? undefined : date(day.date, { weekday: 'narrow' }),
    value: day.minutes,
    detail: duration(day.minutes),
  }))
  const focusPoints = stats.dailyFocus && stats.dailyFocus.length <= 31 ? streakPoints.slice(0, stats.dayCount) : metricPoints(stats.buckets.map(b => b.minutes), duration)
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
    <div key={period} className={styles.grid} data-activity-unit={stats.activityUnit} data-daily-focus={stats.dailyFocus ? true : undefined}>
      <Metric title={text.focus} icon={Timer} tone="sage" value={duration(stats.minutes)} note={comparison}
        kind="bars" points={focusPoints} />
      <Metric title={text.streak} icon={Flame} tone="tomato" value={days(currentStreak)} note={`${text.best} · ${days(bestStreak)}`}
        kind={stats.dailyFocus ? 'calendar' : 'streak'} points={streakPoints} />
      <SessionsMetric stats={stats} period={period} />
      {period === 'today' ? <GoalMetric /> : <ActiveDaysMetric stats={stats} />}
      <Metric title={singleDay ? copy.longestSession : copy.bestDay} icon={Trophy} tone="gold"
        value={bestValue == null ? '—' : duration(bestValue)} note={bestNote}
        kind="line" points={metricPoints(stats.buckets.map(b => b.bestMinutes), duration)} />
      <Metric title={copy.focusScore} icon={Activity} tone="lavender" value={insights ? `${number(insights.score)} / 100` : '•• / 100'}
        note={unlock ? copy.unlockTitle : text.score} unlock={unlock} kind="segments" points={scorePoints} />
    </div>
    <header className={styles.deeper}><h2>{text.deeper}</h2></header>
    <div key={`insights-${period}`} className={`${styles.grid} ${styles.secondary}`}>
      <Metric title={singleDay ? copy.averageSession : text.averageDay} icon={Clock3} tone="neutral" unlock={unlock}
        value={insights ? insights.average === null ? '—' : duration(insights.average) : '•• min'} note={singleDay ? text.averageSessionNote : text.averageDayNote}
        kind="bars" points={insights ? metricPoints(insights.averages, duration) : previewPoints(previewBars)} />
      <Metric title={text.peak} icon={Clock3} tone="teal" unlock={unlock} note={text.peakNote}
        value={insights ? insights.peak === null ? '—' : `${timeLabel(insights.peak)}–${timeLabel((insights.peak + 2) % 24)}` : '••:•• – ••:••'}
        kind="bars" points={peakPoints ?? previewPoints(previewHours)} />
      <FocusGrowthMetric stats={stats} unlock={unlock} />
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
  const yesterday = shiftDate(data.today, -1)
  const customRange = selected === 'yesterday' ? { from: yesterday, to: yesterday } : typeof selected === 'object' ? selected : null
  const period = typeof selected === 'string' ? selected : 'custom'
  const { overview } = data
  const { data: custom, error, mutate } = useCustomOverview(customRange, data.timezone)
  const presetStats = overview.periods[period] ?? overview.periods.today
  const range = customRange ?? { from: presetStats.start, to: presetStats.end }
  const presets = overviewPeriods.flatMap(key => {
    const stats = key === 'yesterday' ? { start: yesterday, end: yesterday } : overview.periods[key]
    return stats ? [{ label: text.periods[key], range: pickerRange(stats.start, stats.end), onSelect: () => setSelection(key) }] : []
  })
  function chooseDates(next: ReportRange) {
    const from = calendarDate(next.from), to = calendarDate(next.to)
    const match = overviewPeriods.find(key => overview.periods[key]?.start === from && overview.periods[key]?.end === to)
    setSelection(from === yesterday && to === yesterday ? 'yesterday' : match ?? { from, to })
  }
  const denied = error?.status === 403 || error?.status === 401
  const snapshot = customRange ? (denied ? undefined : custom) : { ...overview, stats: presetStats, currentStreak: data.summary.currentStreak }

  return <section className={`insight-panel ${styles.overview}`} aria-labelledby="focus-overview-title">
    <header className={styles.heading}>
      <div>
        <h1 id="focus-overview-title">{text.title}</h1>
        <div className={styles.shortcuts} role="group" aria-label={text.period}>
          {(['today', 'lastWeek', 'lastMonth'] as const).map(key => {
            const locked = !pro && key !== 'today'
            return <button key={key} type="button" aria-pressed={period === key}
              aria-label={locked ? `${text.periods[key]} · ${copy.unlockTitle}` : undefined}
              onClick={locked ? onUpgrade : () => setSelection(key)}>
              {text.periods[key]}{locked && <LockKeyhole size={12} aria-hidden="true" />}
            </button>
          })}
        </div>
      </div>
      <ReportDateFilter range={pickerRange(range.from, range.to)} periodLabel={text.periods[period]}
        presets={presets} latestDate={new Date(data.today + 'T00:00:00')}
        onChange={chooseDates} onUpgrade={pro ? undefined : onUpgrade} />
    </header>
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
