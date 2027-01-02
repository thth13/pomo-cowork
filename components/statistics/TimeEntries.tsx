'use client'

import { useEffect, useState } from 'react'
import { addDays } from 'date-fns'
import { CalendarDays, ChevronLeft, ChevronRight, LockKeyhole, Timer, X } from 'lucide-react'
import useSWR from 'swr'
import { useGroupHistory } from '@/components/groups/useGroups'
import ProjectActions from '@/components/ProjectActions'
import { useStatisticsIdentity } from '@/hooks/useStatistics'
import { calendarDate } from '@/lib/calendar'
import { premiumHeaders } from '@/lib/premiumIdentity'
import { projectColorStyle } from '@/lib/projectColors'
import { TIME_ENTRY_LONG_PAGE_SIZE, TIME_ENTRY_PAGE_SIZE, type TimeEntry, type TimeEntryPage } from '@/lib/timeEntries'
import { useStatisticsCopy } from './shared'
import { DeleteEntryDialog, EditEntryDialog } from './TimeEntryDialogs'
import { timeEntriesCopy } from '@/lib/i18n/timeEntries'

/** Page indexes to show; null is a gap. Always seven slots, so the row does not shift between pages. */
function pageSlots(page: number, pages: number): (number | null)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, index) => index)
  if (page < 4) return [0, 1, 2, 3, 4, null, pages - 1]
  if (page > pages - 5) return [0, null, pages - 5, pages - 4, pages - 3, pages - 2, pages - 1]
  return [0, null, page - 1, page, page + 1, null, pages - 1]
}

/** Shown in place of the list to accounts without Pro. */
export function LockedTimeEntries({ onUpgrade }: { onUpgrade: () => void }) {
  const { copy, language } = useStatisticsCopy()
  const text = timeEntriesCopy[language]
  return <section className="insight-panel entries-locked">
    <span className="entries-locked-icon"><LockKeyhole size={20} strokeWidth={1.6} aria-hidden="true" /></span>
    <div><h2>{text.title}</h2><p>{text.locked}</p></div>
    <button type="button" className="insight-button" onClick={onUpgrade}>{copy.proAction}</button>
  </section>
}

export default function TimeEntries({ onChange }: { onChange: () => void }) {
  const token = useStatisticsIdentity()
  const { copy, language, locale, duration, number } = useStatisticsCopy()
  const text = timeEntriesCopy[language]
  const { history } = useGroupHistory()
  const size = history?.sessions ? TIME_ENTRY_LONG_PAGE_SIZE : TIME_ENTRY_PAGE_SIZE
  const [page, setPage] = useState(0)
  const [day, setDay] = useState('')
  const [editing, setEditing] = useState<TimeEntry | null>(null)
  const [deleting, setDeleting] = useState<TimeEntry | null>(null)
  const { data, error, mutate } = useSWR<TimeEntryPage>(token ? ['/api/statistics/entries', token, page, day, size] : null,
    async ([url, auth, pageIndex, date, pageSize]: [string, string, number, string, number]) => {
      const params = new URLSearchParams({ page: String(pageIndex), size: String(pageSize) })
      if (date) {
        const from = new Date(date + 'T00:00')
        params.set('from', from.toISOString())
        params.set('until', addDays(from, 1).toISOString())
      }
      const response = await fetch(url + '?' + params, { headers: premiumHeaders(auth) })
      if (!response.ok) throw new Error('Unable to load time entries')
      return response.json()
    }, { keepPreviousData: true, shouldRetryOnError: false })

  // Deleting the last entry of the last page leaves that page empty.
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / size))
  useEffect(() => { if (data && page >= pages) setPage(pages - 1) }, [data, page, pages])

  const today = new Date()
  const dayLabel = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' })
  const dayHeading = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' })
  const pastYearHeading = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' })
  const hours = (entry: TimeEntry) => time.format(new Date(entry.start)) + (entry.end ? ' – ' + time.format(new Date(entry.end)) : '')
  const when = (entry: TimeEntry) => dayLabel.format(new Date(entry.start)) + ', ' + hours(entry)
  const heading = (date: Date) => {
    const key = calendarDate(date)
    if (key === calendarDate(today)) return text.today
    if (key === calendarDate(addDays(today, -1))) return text.yesterday
    return (date.getFullYear() === today.getFullYear() ? dayHeading : pastYearHeading).format(date)
  }
  const days: { key: string; date: Date; entries: TimeEntry[] }[] = []
  for (const entry of data?.entries ?? []) {
    const date = new Date(entry.start)
    const key = calendarDate(date)
    const group = days.find(item => item.key === key)
    if (group) group.entries.push(entry)
    else days.push({ key, date, entries: [entry] })
  }

  return <section className="insight-panel time-entries">
    <header className="report-header">
      <h2>{text.title}{data && <span className="entries-count">{number(data.total)}</span>}</h2>
      <div className="entries-filter">
        <label><CalendarDays size={16} aria-hidden="true" /><span>{text.day}</span>
          <input type="date" value={day} max={calendarDate(today)} onChange={event => { setDay(event.target.value); setPage(0) }} />
        </label>
        {day && <button type="button" aria-label={text.allDays} title={text.allDays} onClick={() => { setDay(''); setPage(0) }}><X size={16} aria-hidden="true" /></button>}
      </div>
    </header>
    {error && <div className="report-status" role="alert">{data ? copy.refreshingError : copy.error} <button type="button" onClick={() => void mutate()}>{copy.retry}</button></div>}
    {!data && !error && <p className="report-status" role="status">{copy.loading}</p>}
    {data && (data.total === 0 ? <p className="report-status">{day ? text.emptyDay : text.empty}</p> : days.map(group => <section className="entries-day" key={group.key}>
      <h3>{heading(group.date)}</h3>
      <ul>
        {group.entries.map(entry => {
          const name = entry.taskName ?? entry.projectName ?? text.unnamed
          const project = entry.taskName ? entry.projectName : null
          const tracking = entry.type === 'TIME_TRACKING'
          return <li key={entry.id}>
            <span className="entries-when">{hours(entry)}</span>
            <div className="entries-name">
              <i style={projectColorStyle(entry.color)} data-empty={!entry.projectName || undefined} aria-hidden="true" />
              <strong>{name}</strong>
              {(project || tracking || !entry.ranked) && <span>{project}{tracking && <span className="entries-tracking"><Timer size={12} aria-hidden="true" />{text.tracking}</span>}{!entry.ranked && <span className="entries-unranked" title={text.unrankedHint}>{text.unranked}</span>}</span>}
            </div>
            <strong className="entries-duration">{duration(entry.minutes)}</strong>
            <div className="entries-actions">
              <ProjectActions kind="entry" title={`${name}, ${when(entry)}`} disabled={false} onRename={() => setEditing(entry)} onDelete={() => setDeleting(entry)} />
            </div>
          </li>
        })}
      </ul>
    </section>))}
    {pages > 1 && <nav className="entries-pages" aria-label={text.pages}>
      <button type="button" disabled={page === 0} aria-label={text.previous} onClick={() => setPage(page - 1)}><ChevronLeft size={16} aria-hidden="true" /></button>
      {pageSlots(page, pages).map((slot, index) => slot === null ? <span key={`gap-${index}`} aria-hidden="true">…</span>
        : <button type="button" key={slot} aria-current={slot === page ? 'page' : undefined} onClick={() => setPage(slot)}
          aria-label={text.page.replace('{page}', number(slot + 1)).replace('{pages}', number(pages))}>{number(slot + 1)}</button>)}
      <button type="button" disabled={page >= pages - 1} aria-label={text.next} onClick={() => setPage(page + 1)}><ChevronRight size={16} aria-hidden="true" /></button>
    </nav>}
    {editing && token && <EditEntryDialog key={editing.id} entry={editing} token={token} onClose={() => setEditing(null)}
      onSaved={() => { setEditing(null); onChange() }} />}
    {deleting && token && <DeleteEntryDialog key={deleting.id} entry={deleting} when={when(deleting)} token={token} onClose={() => setDeleting(null)}
      onDeleted={() => { setDeleting(null); onChange() }} />}
  </section>
}
