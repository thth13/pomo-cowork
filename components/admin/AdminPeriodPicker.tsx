'use client'

import { useState } from 'react'
import { isCalendarDate } from '@/lib/conversionPeriod'

// Key this component by the applied period so its draft follows URL changes.
export default function AdminPeriodPicker({ id, label, startLabel, resetLabel, help, start, end, today, onApply, onReset }: {
  id: string; label: string; startLabel: string; resetLabel: string; help: string
  start: string; end: string; today: string
  onApply: (start: string, end: string) => void; onReset: () => void
}) {
  const [from, setFrom] = useState(start)
  const [to, setTo] = useState(end)
  const valid = isCalendarDate(from) && isCalendarDate(to) && from <= to && to <= today
  const untouched = !from && !to
  return <form noValidate className="admin-data-filters admin-conversion-range" aria-label={label} onSubmit={event => {
    event.preventDefault()
    if (valid) onApply(from, to)
  }}>
    <label htmlFor={`${id}-start`}>{startLabel}<input id={`${id}-start`} type="date" min="0001-01-01" max={today} value={from} onChange={event => setFrom(event.target.value)} aria-describedby={`${id}-range-help`} /></label>
    <label htmlFor={`${id}-end`}>Through<input id={`${id}-end`} type="date" min={isCalendarDate(from) ? from : '0001-01-01'} max={today} value={to} onChange={event => setTo(event.target.value)} aria-describedby={`${id}-range-help`} /></label>
    <button type="submit" disabled={!valid}>Apply period</button>
    <button type="button" onClick={() => { setFrom(start); setTo(end); onReset() }}>{resetLabel}</button>
    <p id={`${id}-range-help`} className="admin-data-note">{valid || untouched ? help : 'Choose both dates, with the end on or after the start and no later than today.'}</p>
  </form>
}
