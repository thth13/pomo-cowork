'use client'

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Check } from 'lucide-react'
import { shiftDate, weekday, weekStart } from '@/lib/calendar'
import { useStatisticsCopy } from './shared'
import styles from './FocusOverview.module.css'

export interface ChartPoint { label: string; detail: string; value: number | null; tick?: string; date?: string }
export type ChartKind = 'bars' | 'streak' | 'calendar' | 'heatmap' | 'segments' | 'progress' | 'line' | 'comparison'

function CalendarWeekdays({ from, columns }: { from: string; columns: number }) {
  const { date } = useStatisticsCopy()
  const monday = weekStart(from)
  return <span className={styles.calendarWeekdays} aria-hidden="true">
    {Array.from({ length: columns }, (_, i) => <span key={i}>{date(shiftDate(monday, i), { weekday: 'narrow' })}</span>)}
  </span>
}

export default function OverviewChart({ kind, points, title, columns = 1, locked }: {
  kind: ChartKind; points: ChartPoint[]; title: string; columns?: number; locked?: string
}) {
  const plot = useRef<HTMLSpanElement>(null)
  const tooltipId = useId()
  const [active, setActive] = useState<number | null>(null)
  const [tabStop, setTabStop] = useState(0)
  const point = active === null ? null : points[active]
  const tooltipOpen = Boolean(point)
  const line = kind === 'line'
  const comparison = kind === 'comparison'
  const calendar = kind === 'calendar'
  const calendarColumns = points.length > 100 ? 28 : points.length > 31 ? 14 : 7
  const firstDate = points[0]?.date
  const values = points.map(p => p.value ?? 0)
  const max = Math.max(0, ...values)
  const min = Math.min(0, ...values)
  const x = (i: number) => (i + 0.5) * 200 / points.length
  const y = (value: number) => 33 - 29 * (value - min) / (max - min || 1)

  useEffect(() => {
    if (!tooltipOpen) return
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !plot.current?.contains(event.target)) setActive(null)
    }
    const escape = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape') setActive(null) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [tooltipOpen])

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const heatmapColumns = kind === 'heatmap' && Number(getComputedStyle(event.currentTarget).getPropertyValue('--heatmap-columns'))
    const rowSize = calendar ? calendarColumns : heatmapColumns || columns
    const next: Record<string, number> = {
      ArrowLeft: index - 1, ArrowRight: index + 1, ArrowUp: index - rowSize,
      ArrowDown: index + rowSize, Home: 0, End: points.length - 1,
    }
    if (!(event.key in next)) return
    event.preventDefault()
    if (calendar && (next[event.key] < 0 || next[event.key] >= points.length)) return
    const position = Math.max(0, Math.min(points.length - 1, next[event.key]))
    plot.current?.querySelectorAll<HTMLButtonElement>('button')[position]?.focus()
  }

  return <span className={styles.plot} ref={plot} data-kind={kind} data-calendar-columns={calendar ? calendarColumns : undefined} role={locked ? undefined : 'group'} aria-label={locked ? undefined : title}
    onPointerMove={event => {
      if (locked || event.pointerType !== 'touch' || !event.buttons) return
      const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-chart-point]')
      if (hit && event.currentTarget.contains(hit)) setActive(Number(hit.dataset.chartPoint))
    }}
    onPointerLeave={event => { if (event.pointerType !== 'touch') setActive(null) }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setActive(null) }}>
    {calendar && firstDate && <CalendarWeekdays from={firstDate} columns={calendarColumns} />}
    {line && <svg className={styles.line} aria-hidden="true" focusable="false" viewBox="0 0 200 38" preserveAspectRatio="none">
      <path d={points.map((p, i) => p.value === null ? '' : `${i && points[i - 1].value !== null ? 'L' : 'M'}${x(i)},${y(p.value)}`).join(' ')}
        fill="none" stroke="currentColor" strokeWidth="1.7" vectorEffect="non-scaling-stroke" />
      {points.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.value ?? 0)} r={i === active ? 3 : 1.6}
        fill={p.value === null ? 'none' : 'currentColor'} stroke="currentColor" strokeOpacity={p.value === null ? .4 : 1} />)}
    </svg>}
    <span className={styles.marks} style={kind === 'heatmap' ? { gridTemplateColumns: `repeat(var(--heatmap-columns, ${columns}), minmax(0, 1fr))` } : undefined}>
      {points.map((p, i) => {
        const content = <>
          {comparison && <span className={styles.comparisonCaption} aria-hidden="true"><span>{p.tick}</span><strong>{p.detail}</strong></span>}
          {!line && <i aria-hidden="true" data-filled={Boolean(p.value)}
            data-level={kind === 'heatmap' ? Math.ceil(4 * (p.value ?? 0) / (max || 1)) : undefined}
            style={kind === 'bars' ? { height: p.value ? `max(3px, ${100 * p.value / (max || 1)}%)` : '1px' } : undefined}>
            {(kind === 'segments' || kind === 'progress') && <b style={{ width: `${100 * (p.value ?? 0)}%` }} />}
            {comparison && <b style={{ width: `${100 * (p.value ?? 0) / (max || 1)}%` }} />}
            {kind === 'streak' && Boolean(p.value) && <Check size={12} />}
          </i>}
          {!comparison && p.tick && <small aria-hidden="true">{p.tick}</small>}
        </>
        const props = { className: styles.hit, 'data-chart-point': i, 'data-active': i === active, onPointerEnter: () => setActive(i),
          style: calendar && i === 0 && firstDate ? { gridColumnStart: weekday(firstDate) + 1 } : undefined }
        if (locked) return <span key={i} {...props} aria-hidden="true">{content}</span>
        return <button key={i} {...props} type="button" tabIndex={i === Math.min(tabStop, points.length - 1) ? 0 : -1}
          aria-describedby={i === active ? tooltipId : undefined} aria-label={`${title}, ${p.label}. ${p.detail}`}
          onClick={event => { if (event.detail === 0) setActive(i) }}
          onPointerDown={() => setActive(i)}
          onFocus={() => { setTabStop(i); setActive(i) }} onKeyDown={event => navigate(event, i)}>{content}</button>
      })}
    </span>
    {point && <span id={tooltipId} role="tooltip" className={styles.tooltip}>
      <strong>{locked ? title : point.label}</strong><span>{locked ?? point.detail}</span>
    </span>}
  </span>
}
