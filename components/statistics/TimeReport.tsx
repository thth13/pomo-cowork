'use client'

import { useMemo, useState, type CSSProperties } from 'react'
import { addDays } from 'date-fns'
import { ChevronRight, Folder } from 'lucide-react'
import useSWR from 'swr'
import { calendarRange, summarizeReport, type ReportRange, type TimeReportEntry } from '@/lib/timeReport'
import { premiumHeaders } from '@/lib/premiumIdentity'
import { useStatisticsIdentity } from '@/hooks/useStatistics'
import { projectColorStyle } from '@/lib/projectColors'
import { useStatisticsCopy } from './shared'
import ReportDateFilter from './ReportDateFilter'

const labels = {
  en: { title: 'Focus time report', projects: 'Time by project', project: 'Project', all: 'All projects',
    unassigned: 'No project', noTask: 'No task', duration: 'Duration', share: 'Share', total: 'Total',
    day: 'Hours by day', week: 'Hours by week', month: 'Hours by month', year: 'Hours by year', empty: 'No focus time recorded in this period.' },
  es: { title: 'Informe de tiempo de enfoque', projects: 'Tiempo por proyecto', project: 'Proyecto', all: 'Todos los proyectos',
    unassigned: 'Sin proyecto', noTask: 'Sin tarea', duration: 'Duración', share: 'Porcentaje', total: 'Total',
    day: 'Horas por día', week: 'Horas por semana', month: 'Horas por mes', year: 'Horas por año', empty: 'No hay tiempo de enfoque registrado en este período.' },
}

export default function TimeReport({ weekStart, timezone, onUpgrade }: {
  weekStart: string
  timezone: string
  onUpgrade?: () => void
}) {
  const token = useStatisticsIdentity()
  const { language, locale, duration, copy } = useStatisticsCopy()
  const text = labels[language]
  const [selectedRange, setRange] = useState<ReportRange>()
  const currentWeek = useMemo(() => calendarRange('week', new Date(weekStart + 'T12:00:00')), [weekStart])
  const range = selectedRange ?? currentWeek
  const [project, setProject] = useState('')
  const key = token ? ['/api/statistics/report', token, range.from.toISOString(), addDays(range.to, 1).toISOString(), timezone] as const : null
  const { data: entries, error, mutate } = useSWR<TimeReportEntry[]>(key, async ([url, auth, from, until, zone]: readonly string[]) => {
    const params = new URLSearchParams({ from, until, timezone: zone })
    const response = await fetch(url + '?' + params, { headers: premiumHeaders(auth) })
    if (!response.ok) throw new Error('Unable to load time report')
    return response.json()
  }, { shouldRetryOnError: false, refreshInterval: 60_000 })
  const report = useMemo(() => summarizeReport(entries ?? [], range, project), [entries, range, project])
  const hours = (minutes: number) => (minutes / 60).toLocaleString(locale, { maximumFractionDigits: 2 }) + ' h'
  const percent = (minutes: number) => (minutes / report.total).toLocaleString(locale, { style: 'percent', maximumFractionDigits: 1 })
  const label = new Intl.DateTimeFormat(locale, report.unit === 'year' ? { year: 'numeric' } : report.unit === 'month'
    ? { month: 'short', year: '2-digit' } : { month: 'short', day: 'numeric' })
  const peak = report.bars.reduce((max, bar) => Math.max(max, bar.minutes), 0)
  const step = [15, 30, 60, 120, 240, 480, 720, 1440].find(tick => tick * 4 >= peak) ?? Math.ceil(peak / (4 * 1440)) * 1440
  const ceiling = step * 4

  return <section className="insight-panel time-report">
    <header className="report-header">
      <h2>{text.title}</h2>
      <div className="report-filters">
        <ReportDateFilter range={range} onUpgrade={onUpgrade} onChange={next => { setRange(next); setProject('') }} />
        <label className="report-project-filter">
          <Folder size={15} aria-hidden="true" /><span className="sr-only">{text.project}</span>
          <select value={project} onChange={event => setProject(event.target.value)}>
            <option value="">{text.all}</option>
            {report.options.map(([key, name]) => <option key={key} value={key}>{name ?? text.unassigned}</option>)}
          </select>
        </label>
      </div>
    </header>
    {error && <div className="report-status" role="alert">{entries ? copy.refreshingError : copy.error} <button type="button" onClick={() => void mutate()}>{copy.retry}</button></div>}
    {!entries && !error && <p className="report-status" role="status">{copy.loading}</p>}
    {entries && <>
      <div className="report-chart-heading">
        <h3>{text[report.unit]}</h3>
        <span>{text.total} <strong>{duration(report.total)}</strong></span>
      </div>
      <div className="report-chart" data-short-period={report.bars.length <= 7 || undefined} role="group" aria-label={text[report.unit]}>
        <div className="report-axis" aria-hidden="true">{[4, 3, 2, 1, 0].map(tick => <span key={tick}>{hours(tick * step)}</span>)}</div>
        <div className="report-plot-scroll" tabIndex={0} aria-label={text[report.unit]}>
          <ul className="report-bars" style={{ '--bar-count': report.bars.length } as CSSProperties}>
            {report.bars.map(bar => {
              const date = label.format(bar.date)
              return <li key={bar.date.getTime()} aria-label={date + ' · ' + duration(bar.minutes)} title={date + ' · ' + duration(bar.minutes)}>
                <div className="report-bar-track" aria-hidden="true" style={{ '--bar-size': (bar.minutes / ceiling * 100) + '%' } as CSSProperties}>
                  <div className="report-bar" />
                  <span>{hours(bar.minutes)}</span>
                </div>
                <span className="report-bar-date" aria-hidden="true">{date}</span>
              </li>
            })}
          </ul>
        </div>
      </div>
      <div className="report-breakdown">
        <h3>{text.projects}</h3>
        {report.total === 0 ? <p className="report-status">{text.empty}</p> : <>
          <div className="report-row report-columns"><span>{text.project}</span><span>{text.duration}</span><span>{text.share}</span></div>
          {report.projects.map(group => <details className="report-project" key={group.key}>
            <summary className="report-row">
              <span className="report-name"><ChevronRight className="report-chevron" size={15} aria-hidden="true" /><i style={projectColorStyle(group.color)} aria-hidden="true" />{group.name ?? text.unassigned}</span>
              <strong>{duration(group.minutes)}</strong><span>{percent(group.minutes)}</span>
            </summary>
            <ul>{group.tasks.map(task => <li className="report-row report-task" key={task.key}>
              <span>{task.name ?? text.noTask}</span><span>{duration(task.minutes)}</span><span>{percent(task.minutes)}</span>
            </li>)}</ul>
          </details>)}
          <div className="report-row report-total"><strong>{text.total}</strong><strong>{duration(report.total)}</strong><span>{percent(report.total)}</span></div>
        </>}
      </div>
    </>}
  </section>
}
