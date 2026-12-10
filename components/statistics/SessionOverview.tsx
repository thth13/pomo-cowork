'use client'

import { ArrowUpRight, CalendarDays, History } from 'lucide-react'
import HomeLink from '@/components/HomeLink'
import type { DashboardStatisticsData } from '@/lib/statistics'
import { useStatisticsCopy } from './shared'

export default function SessionOverview({ data }: { data: DashboardStatisticsData }) {
  const { copy, duration, number, date, locale } = useStatisticsCopy()
  const { today, latestSession } = data.summary
  return <section className="insight-day-brief" aria-labelledby="focus-today-heading">
    <header className="insight-brief-heading">
      <h2 id="focus-today-heading"><CalendarDays size={17} aria-hidden="true" />{copy.today}</h2>
      <span>{date(today.date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
    </header>
    <dl className="insight-day-metrics">
      <div><dt>{copy.focusTime}</dt><dd>{duration(today.minutes)}</dd></div>
      <div><dt>{copy.workSessions}</dt><dd>{number(today.sessions)}</dd></div>
    </dl>
    {latestSession ? <div className="insight-latest-session">
      <h3><History size={14} aria-hidden="true" />{copy.latestSession}</h3>
      <strong>{latestSession.task || copy.untitled}</strong>
      <p><time dateTime={new Date(latestSession.at).toISOString()}>{new Date(latestSession.at).toLocaleString(locale, {
        timeZone: data.timezone, dateStyle: 'medium', timeStyle: 'short',
      })}</time> · {duration(latestSession.minutes)}</p>
    </div> : <HomeLink className="insight-text-link">{copy.start}<ArrowUpRight size={15} aria-hidden="true" /></HomeLink>}
  </section>
}
