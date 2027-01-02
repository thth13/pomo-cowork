'use client'

import { useId, useState, type FormEvent } from 'react'
import { ArrowRight, Minus, Plus, AlertTriangle } from 'lucide-react'
import useSWR from 'swr'
import CommunityDialog from '@/components/CommunityDialog'
import { calendarDate } from '@/lib/calendar'
import { timeEntriesCopy } from '@/lib/i18n/timeEntries'
import { premiumHeaders } from '@/lib/premiumIdentity'
import { projectColorStyle } from '@/lib/projectColors'
import { MAX_ENTRY_MINUTES, MAX_ENTRY_NAME, MIN_ENTRY_DATE, type TimeEntry, type TimeEntryChange } from '@/lib/timeEntries'
import type { TaskOption } from '@/types/task'
import { useStatisticsCopy } from './shared'

// The entry's own project or task when it is no longer in the user's list.
const KEEP = 'keep'

const clock = (date: Date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`

interface EditProps { entry: TimeEntry; token: string; onClose: () => void; onSaved: () => void }

export function EditEntryDialog(props: EditProps) {
  const { copy, language } = useStatisticsCopy()
  const [busy, setBusy] = useState(false)
  const { data, error, mutate } = useSWR<TaskOption[]>(['/api/tasks', props.token, 'time-entries'], async ([url, auth]: string[]) => {
    const response = await fetch(url, { headers: premiumHeaders(auth) })
    if (!response.ok) throw new Error('Unable to load projects')
    return response.json()
  }, { revalidateOnFocus: false, shouldRetryOnError: false })
  return <CommunityDialog open className="entry-dialog" title={timeEntriesCopy[language].editTitle} busy={busy} onClose={props.onClose}>
    {data ? <EntryForm {...props} tasks={data} busy={busy} setBusy={setBusy} />
      : error ? <div className="community-error" role="alert">{copy.error} <button type="button" className="community-button" onClick={() => void mutate()}>{copy.retry}</button></div>
        : <p role="status">{copy.loading}</p>}
  </CommunityDialog>
}

function EntryForm({ entry, token, tasks, busy, setBusy, onClose, onSaved }: EditProps & {
  tasks: TaskOption[]
  busy: boolean
  setBusy: (busy: boolean) => void
}) {
  const { language, locale, duration } = useStatisticsCopy()
  const text = timeEntriesCopy[language]
  const [initial] = useState(() => {
    const project = tasks.some(task => !task.parentId && task.id === entry.projectId) ? entry.projectId! : entry.projectName ? KEEP : ''
    const task = tasks.some(item => item.parentId === project && item.id === entry.taskId) ? entry.taskId! : entry.taskName ? KEEP : ''
    return { project, task, name: entry.taskName ?? '', day: calendarDate(new Date(entry.start)), time: clock(new Date(entry.start)), minutes: String(entry.minutes) }
  })
  const minutesId = useId()
  const [form, setForm] = useState(initial)
  const [error, setError] = useState('')
  const change = (next: Partial<typeof initial>) => { setForm({ ...form, ...next }); setError('') }
  const projects = tasks.filter(task => !task.parentId && (!task.completed || task.id === initial.project))
  const projectTasks = tasks.filter(task => task.parentId && task.parentId === form.project && (!task.completed || task.id === initial.task))

  // Matches the server: a move keeps the entry's pauses, a new duration replaces them.
  const minutes = Number(form.minutes)
  const moved = form.day !== initial.day || form.time !== initial.time
  const start = moved ? new Date(`${form.day}T${form.time}`) : new Date(entry.start)
  const end = minutes === entry.minutes && entry.end
    ? new Date(new Date(entry.end).getTime() + start.getTime() - new Date(entry.start).getTime())
    : new Date(start.getTime() + minutes * 60_000)
  const showEnd = minutes > 0 && !Number.isNaN(end.getTime())
  const inFuture = showEnd && end > new Date()
  // Time was already added earlier and the duration stays as it is: still off leaderboards.
  const added = Number.isFinite(minutes) ? minutes - entry.recordedMinutes : 0
  const maxMinutes = Math.max(MAX_ENTRY_MINUTES, entry.minutes)
  const step = (by: number) => change({ minutes: String(Math.min(maxMinutes, Math.max(1, (Math.round(minutes) || 0) + by))) })
  const color = tasks.find(task => task.id === form.project)?.color ?? (form.project === initial.project ? entry.color : null)
  const dayLabel = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' })
  const timeLabel = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' })

  async function save(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const body: TimeEntryChange = {}
    if (moved) body.start = start.toISOString()
    if (Number(form.minutes) !== entry.minutes) body.minutes = Number(form.minutes)
    if (!form.project) {
      if (initial.project || form.name.trim() !== initial.name) body.work = { projectId: null, name: form.name.trim() }
    } else if (form.project !== initial.project || form.task !== initial.task) {
      body.work = { projectId: form.project, taskId: form.task || null }
    }
    if (!Object.keys(body).length) { onClose(); return }

    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/statistics/entries/' + encodeURIComponent(entry.id), {
        method: 'PATCH', headers: { ...premiumHeaders(token), 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      if (response.ok) { onSaved(); return }
      const result = await response.json().catch(() => null)
      setError(result?.error === 'FUTURE' ? text.future : text.saveError)
    } catch {
      setError(text.saveError)
    } finally {
      setBusy(false)
    }
  }

  return <form className="entry-form" onSubmit={event => { void save(event) }}>
    <div className="entry-preview">
      <i style={projectColorStyle(color)} data-empty={!form.project || undefined} aria-hidden="true" />
      {showEnd ? <>
        <strong>{duration(minutes)}</strong>
        <span>{dayLabel.format(start)}<b>{timeLabel.format(start)}<ArrowRight size={13} aria-hidden="true" />{timeLabel.format(end)}</b></span>
      </> : <span>{text.incomplete}</span>}
    </div>

    <div className="entry-form-work">
      <label className="community-field">{text.project}
        <span className="entry-select">
          <select value={form.project} disabled={busy} onChange={event => change({
            project: event.target.value, task: event.target.value === initial.project ? initial.task : '',
          })}>
            <option value="">{text.noProject}</option>
            {initial.project === KEEP && <option value={KEEP}>{entry.projectName}</option>}
            {projects.map(project => <option key={project.id} value={project.id}>{project.title}</option>)}
          </select>
        </span>
      </label>
      {!form.project ? <label className="community-field">{text.name}
        <input value={form.name} required pattern=".*\S.*" maxLength={Math.max(MAX_ENTRY_NAME, initial.name.length)} disabled={busy} onChange={event => change({ name: event.target.value })} />
      </label> : form.project !== KEEP && <label className="community-field">{text.task}
        <span className="entry-select">
          <select value={form.task} disabled={busy} onChange={event => change({ task: event.target.value })}>
            <option value="">{text.noTask}</option>
            {form.project === initial.project && initial.task === KEEP && <option value={KEEP}>{entry.taskName}</option>}
            {projectTasks.map(task => <option key={task.id} value={task.id}>{task.title}</option>)}
          </select>
        </span>
      </label>}
    </div>

    <div className="entry-form-time">
      <label className="community-field">{text.date}
        <input type="date" value={form.day} required min={MIN_ENTRY_DATE.slice(0, 10)} max={calendarDate(new Date())} disabled={busy} onChange={event => change({ day: event.target.value })} />
      </label>
      <label className="community-field">{text.start}
        <input type="time" value={form.time} required disabled={busy} onChange={event => change({ time: event.target.value })} />
      </label>
      <div className="community-field entry-form-duration">
        <label htmlFor={minutesId}>{text.minutes}</label>
        <div className="entry-stepper">
          <button type="button" aria-label={text.less} title={text.less} disabled={busy || !(minutes > 1)} onClick={() => step(-5)}><Minus size={16} aria-hidden="true" /></button>
          <input id={minutesId} type="number" inputMode="numeric" value={form.minutes} required step={1} min={Math.min(1, entry.minutes)}
            max={maxMinutes} disabled={busy} onChange={event => change({ minutes: event.target.value })} />
          <button type="button" aria-label={text.more} title={text.more} disabled={busy || minutes >= maxMinutes} onClick={() => step(5)}><Plus size={16} aria-hidden="true" /></button>
        </div>
      </div>
    </div>

    <div role="status">
      {inFuture ? <p className="entry-notice"><AlertTriangle size={18} aria-hidden="true" /><span>{text.future}</span></p>
        : added > 0 && <p className="entry-notice"><AlertTriangle size={18} aria-hidden="true" /><span><strong>{text.addedTitle}</strong>{text.added
          .replace('{added}', duration(added)).split('{recorded}').join(duration(entry.recordedMinutes))}</span></p>}
    </div>
    {error && <p className="community-error" role="alert">{error}</p>}
    <div className="community-actions entry-form-actions">
      <button type="button" className="community-button" disabled={busy} onClick={onClose}>{text.cancel}</button>
      <button type="submit" className="community-button community-button-primary" disabled={busy || inFuture}>{busy ? text.saving : added > 0 ? text.saveUnranked : text.save}</button>
    </div>
  </form>
}

export function DeleteEntryDialog({ entry, when, token, onClose, onDeleted }: {
  entry: TimeEntry
  when: string
  token: string
  onClose: () => void
  onDeleted: () => void
}) {
  const { language, duration } = useStatisticsCopy()
  const text = timeEntriesCopy[language]
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function remove() {
    setBusy(true)
    setFailed(false)
    try {
      const response = await fetch('/api/statistics/entries/' + encodeURIComponent(entry.id), { method: 'DELETE', headers: premiumHeaders(token) })
      // 404: already deleted in another tab.
      if (response.ok || response.status === 404) { onDeleted(); return }
      setFailed(true)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return <CommunityDialog open title={text.deleteTitle} description={text.deleteHint} busy={busy} onClose={onClose}>
    <div className="entry-summary"><span><b>{entry.taskName ?? entry.projectName ?? text.unnamed}</b>{when}</span><strong>{duration(entry.minutes)}</strong></div>
    {failed && <p className="community-error" role="alert">{text.deleteError}</p>}
    <div className="community-actions entry-form-actions">
      <button type="button" className="community-button" disabled={busy} onClick={onClose}>{text.cancel}</button>
      <button type="button" className="community-button community-button-danger" disabled={busy} onClick={() => { void remove() }}>{busy ? text.deleting : text.remove}</button>
    </div>
  </CommunityDialog>
}
