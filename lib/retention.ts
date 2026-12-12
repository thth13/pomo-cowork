import { isCalendarDate, kyivDate, shiftCalendarDate } from './conversionPeriod'

export const MAX_RETENTION_DAYS = 180
export const DEFAULT_RETENTION_DAYS = 56

export function retentionDates(days = DEFAULT_RETENTION_DAYS, now = new Date()) {
  const today = kyivDate(now)
  return { start: shiftCalendarDate(today, -days), end: shiftCalendarDate(today, -1) }
}

export function retentionPeriod(start: string, end: string, now = new Date()) {
  const through = shiftCalendarDate(kyivDate(now), -1)
  if (!isCalendarDate(start) || !isCalendarDate(end) || start > end || end > through) return null
  // ISO date arithmetic counts calendar boundaries even across 23/25-hour days.
  const days = (Date.parse(end) - Date.parse(start)) / 86400000 + 1
  if (days > MAX_RETENTION_DAYS) return null
  const previousStart = shiftCalendarDate(start, -days)
  if (!isCalendarDate(previousStart)) return null
  return {
    start, end, through, previousStart, previousEnd: shiftCalendarDate(start, -1),
    // Compare the same number of observable entry dates for every metric.
    previousThrough: shiftCalendarDate(through, -days),
  }
}

export type RetentionPeriod = NonNullable<ReturnType<typeof retentionPeriod>>

// Last day required for an outcome to be fully observable. D0 is the first focus day.
export const maturity = { d1: 1, d3: 3, d7: 7, d14: 14, d30: 30, repeat: 6, habit: 6, week2: 13 }
export type RetentionMetric = keyof typeof maturity
const metrics = Object.keys(maturity) as RetentionMetric[]

export type RetentionRow = Record<RetentionMetric, number> & {
  day: string
  guest: boolean
  room: boolean
  chat: boolean
  project: boolean
  people: number
}

export interface ActivationRow {
  guest: boolean
  profiles: number
  pending: number
  starters: number
  firstTry: number
  activated: number
}

export interface WeeklyRow {
  guest: boolean
  retained: number
  newcomers: number
  reactivated: number
  inactive: number
}

export type RetentionRate = { returned: number; eligible: number }
export type RetentionSummary = { people: number } & Record<RetentionMetric, RetentionRate>

function summarize(rows: RetentionRow[], through: string): RetentionSummary {
  const summary = { people: rows.reduce((sum, row) => sum + row.people, 0) } as RetentionSummary
  for (const key of metrics) {
    const cutoff = shiftCalendarDate(through, -maturity[key])
    const rate = { returned: 0, eligible: 0 }
    for (const row of rows) {
      if (row.day > cutoff) continue
      rate.returned += row[key]
      rate.eligible += row.people
    }
    summary[key] = rate
  }
  return summary
}

function cohortRows(rows: RetentionRow[], period: RetentionPeriod, weekly: boolean) {
  const groups = new Map<string, RetentionRow[]>()
  for (const row of rows) {
    const weekday = new Date(row.day).getUTCDay()
    const start = weekly ? shiftCalendarDate(row.day, -((weekday + 6) % 7)) : row.day
    const group = groups.get(start) ?? []
    group.push(row)
    groups.set(start, group)
  }
  return Array.from(groups.keys()).sort().reverse().map(start => {
    const end = weekly ? shiftCalendarDate(start, 6) : start
    return {
      start: start < period.start ? period.start : start,
      end: end > period.end ? period.end : end,
      summary: summarize(groups.get(start)!, period.through),
    }
  })
}

export const audiences = ['all', 'registered', 'guests'] as const
export type RetentionAudience = typeof audiences[number]

export function retentionReport(period: RetentionPeriod, rows: RetentionRow[], activation: ActivationRow[], weekly: WeeklyRow[] = []) {
  function forAudience(audience: RetentionAudience) {
    const included = ({ guest }: { guest: boolean }) => audience === 'all' || guest === (audience === 'guests')
    const selected = rows.filter(included)
    const current = selected.filter(row => row.day >= period.start && row.day <= period.end)
    const previous = selected.filter(row => row.day >= period.previousStart && row.day <= period.previousEnd)
    const totals = { profiles: 0, pending: 0, starters: 0, firstTry: 0, activated: 0 }
    for (const row of activation.filter(included)) {
      totals.profiles += row.profiles
      totals.pending += row.pending
      totals.starters += row.starters
      totals.firstTry += row.firstTry
      totals.activated += row.activated
    }
    const activity = { retained: 0, newcomers: 0, reactivated: 0, inactive: 0 }
    for (const row of weekly.filter(included)) {
      activity.retained += row.retained
      activity.newcomers += row.newcomers
      activity.reactivated += row.reactivated
      activity.inactive += row.inactive
    }

    return {
      activation: totals,
      activity: {
        ...activity,
        active: activity.retained + activity.newcomers + activity.reactivated,
        previous: activity.retained + activity.inactive,
      },
      current: summarize(current, period.through),
      previous: summarize(previous, period.previousThrough),
      weeks: cohortRows(current, period, true),
      days: cohortRows(current, period, false),
      features: {
        timer: summarize(current.filter(row => !row.room && !row.chat && !row.project), period.through),
        room: summarize(current.filter(row => row.room), period.through),
        chat: summarize(current.filter(row => row.chat), period.through),
        project: summarize(current.filter(row => row.project), period.through),
      },
    }
  }
  return { period, all: forAudience('all'), registered: forAudience('registered'), guests: forAudience('guests') }
}

export type RetentionReport = ReturnType<typeof retentionReport>
