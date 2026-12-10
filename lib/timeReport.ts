import {
  addDays, differenceInCalendarDays, eachDayOfInterval,
  eachMonthOfInterval, eachWeekOfInterval, eachYearOfInterval, endOfMonth, endOfQuarter, endOfWeek,
  endOfYear, startOfDay, startOfMonth, startOfQuarter,
  startOfWeek, startOfYear,
} from 'date-fns'
import { calendarDate } from '@/lib/calendar'

export interface TimeReportEntry {
  at: string
  minutes: number
  projectKey: string
  projectName: string | null
  color: string | null
  taskKey: string
  taskName: string | null
}

export type ReportUnit = 'day' | 'week' | 'month' | 'quarter' | 'year' | 'custom'
export interface ReportRange { from: Date; to: Date; unit: ReportUnit }

const monday = { weekStartsOn: 1 } as const

export function calendarRange(unit: Exclude<ReportUnit, 'custom'>, day: Date): ReportRange {
  switch (unit) {
    case 'day': return { unit, from: startOfDay(day), to: startOfDay(day) }
    case 'week': return { unit, from: startOfWeek(day, monday), to: startOfDay(endOfWeek(day, monday)) }
    case 'month': return { unit, from: startOfMonth(day), to: startOfDay(endOfMonth(day)) }
    case 'quarter': return { unit, from: startOfQuarter(day), to: startOfDay(endOfQuarter(day)) }
    case 'year': return { unit, from: startOfYear(day), to: startOfDay(endOfYear(day)) }
  }
}

export function shiftRange(range: ReportRange, direction: 1 | -1): ReportRange {
  if (range.unit !== 'custom') return calendarRange(range.unit, addDays(direction < 0 ? range.from : range.to, direction))
  const days = direction * (differenceInCalendarDays(range.to, range.from) + 1)
  return { unit: 'custom', from: addDays(range.from, days), to: addDays(range.to, days) }
}

interface TimeGroup { key: string; name: string | null; minutes: number }
interface ProjectGroup extends TimeGroup { color: string | null; tasks: Map<string, TimeGroup> }

export function summarizeReport(entries: TimeReportEntry[], range: ReportRange, selectedProject: string) {
  const days = differenceInCalendarDays(range.to, range.from) + 1
  const interval = { start: range.from, end: range.to }
  const unit: 'day' | 'week' | 'month' | 'year' = days <= 31 ? 'day' : days <= 120 ? 'week' : days <= 730 ? 'month' : 'year'
  const dates = unit === 'day' ? eachDayOfInterval(interval) : unit === 'week' ? eachWeekOfInterval(interval, monday)
    : unit === 'month' ? eachMonthOfInterval(interval) : eachYearOfInterval(interval)
  const bars = dates.map(date => ({ date, minutes: 0 }))
  const buckets = new Map(bars.map(bar => [calendarDate(bar.date), bar] as const))
  const projects = new Map<string, ProjectGroup>()
  const options = new Map<string, string | null>()
  const until = addDays(range.to, 1)
  let total = 0
  for (const entry of entries) {
    const day = new Date(entry.at)
    if (day < range.from || day >= until) continue
    if (!options.has(entry.projectKey)) options.set(entry.projectKey, entry.projectName)
    if (selectedProject && selectedProject !== entry.projectKey) continue
    const start = unit === 'week' ? startOfWeek(day, monday) : unit === 'month' ? startOfMonth(day) : unit === 'year' ? startOfYear(day) : day
    const bar = buckets.get(calendarDate(start))
    if (!bar) continue
    bar.minutes += entry.minutes
    total += entry.minutes
    const project = projects.get(entry.projectKey) ?? {
      key: entry.projectKey, name: entry.projectName, minutes: 0, color: entry.color, tasks: new Map<string, TimeGroup>(),
    }
    project.minutes += entry.minutes
    const task = project.tasks.get(entry.taskKey) ?? { key: entry.taskKey, name: entry.taskName, minutes: 0 }
    task.minutes += entry.minutes
    project.tasks.set(task.key, task)
    projects.set(project.key, project)
  }
  const byDuration = (a: TimeGroup, b: TimeGroup) => b.minutes - a.minutes
  return {
    unit, bars, total, options: Array.from(options.entries()),
    projects: Array.from(projects.values()).sort(byDuration).map(project => ({
      ...project, tasks: Array.from(project.tasks.values()).sort(byDuration),
    })),
  }
}
