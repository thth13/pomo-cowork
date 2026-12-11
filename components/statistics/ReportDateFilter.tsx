'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { addDays, differenceInCalendarDays, isSameDay, subMonths, subWeeks } from 'date-fns'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, LockKeyhole } from 'lucide-react'
import { DayPicker, type DateRange } from 'react-day-picker'
import { es } from 'react-day-picker/locale'
import { calendarRange, shiftRange, type ReportRange } from '@/lib/timeReport'
import { useI18n } from '@/components/I18nProvider'
import { leaderboardCopy } from '@/lib/i18n/leaderboard'
import 'react-day-picker/style.css'

interface DatePreset { label: string; range: ReportRange; onSelect?: () => void }

export default function ReportDateFilter({ range, onChange, onUpgrade, presets: suppliedPresets, latestDate, periodLabel }: {
  range: ReportRange
  onChange: (range: ReportRange) => void
  onUpgrade?: () => void
  presets?: DatePreset[]
  latestDate?: Date
  periodLabel?: string
}) {
  const { language, t } = useI18n()
  const spanish = language === 'es'
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [compact, setCompact] = useState(false)
  const [draft, setDraft] = useState<DateRange>()
  const today = new Date()
  const presets: DatePreset[] = suppliedPresets ?? [
    { label: t.leaderboard.today, range: calendarRange('day', today) },
    { label: spanish ? 'Esta semana' : 'This week', range: calendarRange('week', today) },
    { label: t.stats.thisMonth, range: calendarRange('month', today) },
    { label: spanish ? 'Este trimestre' : 'This quarter', range: calendarRange('quarter', today) },
    { label: spanish ? 'Este año' : 'This year', range: calendarRange('year', today) },
    { label: spanish ? 'Semana pasada' : 'Last week', range: calendarRange('week', subWeeks(today, 1)) },
    { label: spanish ? 'Mes pasado' : 'Last month', range: calendarRange('month', subMonths(today, 1)) },
  ]
  const format = new Intl.DateTimeFormat(spanish ? 'es-ES' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' })
  const dates = format.formatRange(range.from, range.to)
  const showArrows = !(periodLabel && onUpgrade)
  const choose = (next: ReportRange, selectPreset?: () => void) => {
    if (selectPreset) selectPreset()
    else onChange(next)
    setOpen(false)
    trigger.current?.focus()
  }
  const move = (direction: -1 | 1) => {
    const next = shiftRange(range, direction)
    if (latestDate && next.to > latestDate) {
      choose({ from: addDays(latestDate, -differenceInCalendarDays(next.to, next.from)), to: latestDate, unit: 'custom' })
    } else choose(next)
  }
  const toggleCalendar = () => {
    if (!open) setDraft({ from: range.from, to: range.to })
    setOpen(!open)
  }
  useEffect(() => {
    if (!open) return
    const small = window.matchMedia('(max-width: 720px)')
    const resize = () => setCompact(small.matches)
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    resize()
    small.addEventListener('change', resize)
    document.addEventListener('pointerdown', outside)
    return () => {
      small.removeEventListener('change', resize)
      document.removeEventListener('pointerdown', outside)
    }
  }, [open])

  return <div className="report-date" ref={root} onKeyDown={event => {
    if (open && event.key === 'Escape') { setOpen(false); trigger.current?.focus() }
  }} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }}>
    <div className="report-date-nav">
      {showArrows && <button type="button" aria-label={leaderboardCopy[language].previousPeriod} onClick={onUpgrade ?? (() => move(-1))}>
        <ChevronLeft size={16} />
      </button>}
      <button type="button" className="report-date-trigger" ref={trigger} onClick={onUpgrade ?? toggleCalendar}
        aria-label={periodLabel && onUpgrade ? `${periodLabel}, ${dates}. ${t.stats.proTitle}` : undefined}
        aria-controls={open ? id : undefined} aria-expanded={onUpgrade ? undefined : open} aria-haspopup={onUpgrade ? 'dialog' : undefined}>
        <CalendarDays size={16} aria-hidden="true" />
        <span>{periodLabel && <strong>{periodLabel} </strong>}{dates}</span>
        {periodLabel && onUpgrade ? <LockKeyhole size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
      </button>
      {showArrows && <button type="button" aria-label={leaderboardCopy[language].nextPeriod} disabled={!onUpgrade && !!latestDate && range.to >= latestDate}
        onClick={onUpgrade ?? (() => move(1))}>
        <ChevronRight size={16} />
      </button>}
    </div>
    {open && <div className="report-calendar" id={id} role="group" aria-label={t.leaderboard.customRange}>
      <div className="report-presets">
        {presets.map(preset => <button type="button" key={preset.label}
          aria-pressed={periodLabel ? preset.label === periodLabel : isSameDay(preset.range.from, range.from) && isSameDay(preset.range.to, range.to)}
          onClick={() => choose(preset.range, preset.onSelect)}>{preset.label}</button>)}
      </div>
      <DayPicker mode="range" required resetOnSelect navLayout="around" selected={draft} defaultMonth={range.from}
        disabled={latestDate ? { after: latestDate } : undefined} endMonth={latestDate}
        numberOfMonths={periodLabel || compact ? 1 : 2} weekStartsOn={1} locale={spanish ? es : undefined}
        onSelect={next => {
          setDraft(next)
          if (next?.from && next.to) choose({ from: next.from, to: next.to, unit: 'custom' })
        }} />
    </div>}
  </div>
}
