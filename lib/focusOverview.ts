import { shiftDate, shiftMonth, weekday } from '@/lib/calendar'
import type { FocusDay } from '@/lib/statistics'

export const overviewPeriods = ['today', 'week', 'month', 'threeMonths', 'year', 'all'] as const
export type OverviewPreset = typeof overviewPeriods[number]
export type OverviewPeriod = OverviewPreset | 'custom'
export interface OverviewRange { from: string; to: string }
export type ActivityUnit = 'hour' | 'day' | 'week' | 'month'

export function focusScore(activeDays: number, dayCount: number, completed: number, sessions: number) {
  return sessions ? Math.round(60 * activeDays / dayCount + 40 * completed / sessions) : 0
}

export function peakFocusHour(hours: number[]) {
  const windows = hours.map((minutes, hour) => minutes + hours[(hour + 1) % 24])
  const peak = Math.max(...windows)
  return peak ? windows.indexOf(peak) : null
}

export interface FocusBucket {
  minutes: number
  completed: number
  sessions: number
  bestMinutes: number
}

export interface SessionActivityCell {
  from: string
  to: string
  completed: number
}

export interface PeriodOverview {
  start: string
  end: string
  activityUnit: ActivityUnit
  dayCount: number
  dailyFocus?: Pick<FocusDay, 'date' | 'minutes'>[]
  minutes: number
  completed: number
  completedDelta: number | null
  sessionActivity: SessionActivityCell[]
  activeDays: number
  bestDay: FocusDay | null
  buckets: { from: string; to: string; days: number; activeDays: number; minutes: number; completed: number; bestMinutes: number }[]
  change: number | null
  insights: {
    score: number; average: number | null; hours: number[]; peak: number | null
    averages: (number | null)[]; changes: (number | null)[]
    growthPeriods: (OverviewRange & { minutes: number })[]
  } | null
}

export interface FocusOverviewData {
  periods: { today: PeriodOverview } & Partial<Record<OverviewPeriod, PeriodOverview>>
  streakDays: { date: string; minutes: number }[]
  bestStreak: number
  longestToday: { minutes: number; start: string } | null
}

export type CustomOverviewData = Pick<FocusOverviewData, 'streakDays' | 'bestStreak' | 'longestToday'> & {
  stats: PeriodOverview
  currentStreak: number
}

const daysBetween = (start: string, end: string) => (Date.parse(end) - Date.parse(start)) / 86_400_000
const percentChange = (value: number, previous: number) => previous ? Math.round(100 * (value - previous) / previous) : null

interface OverviewSource {
  daily: Map<string, FocusDay>
  hoursByDay: Map<string, number[]>
  todayHours: FocusBucket[]
  completionsByHour: number[]
  today: string
  customStart?: string
  firstDay: string
  pro: boolean
  bestStreak: number
  longestToday: FocusOverviewData['longestToday']
}

export function buildFocusOverview({ daily, hoursByDay, todayHours, completionsByHour, today, customStart, firstDay, pro, bestStreak, longestToday }: OverviewSource): FocusOverviewData {
  function focusDays(start: string, count: number) {
    return Array.from({ length: count }, (_, index) => {
      const date = shiftDate(start, index)
      return { date, minutes: daily.get(date)?.minutes ?? 0 }
    })
  }

  // All twelve monthly windows end on the selected day, including across leap years.
  const until = shiftDate(today, 1)
  const yearBoundaries = Array.from({ length: 13 }, (_, i) => {
    const monthStart = shiftMonth(until, i - 12)
    const lastDay = shiftDate(shiftMonth(monthStart, 1), -1)
    return shiftDate(monthStart, Math.min(Number(until.slice(-2)), Number(lastDay.slice(-2))) - 1)
  })

  function sessionActivity(period: OverviewPeriod, unit: ActivityUnit, start: string, end: string): SessionActivityCell[] {
    if (unit === 'hour') return completionsByHour.map(completed => ({ from: today, to: today, completed }))

    const cells: SessionActivityCell[] = []
    if (unit === 'month') {
      for (let from = start; from <= end;) {
        const next = period === 'year' ? yearBoundaries[cells.length + 1] : shiftMonth(from, 1)
        const last = shiftDate(next, -1)
        cells.push({ from, to: last < end ? last : end, completed: 0 })
        from = next
      }
      if (period === 'year') {
        daily.forEach(day => {
          if (day.date < start || day.date > end) return
          const cell = cells.find(bucket => day.date <= bucket.to)
          if (cell) cell.completed += day.completed
        })
      } else {
        const byMonth = new Map(cells.map(cell => [cell.from.slice(0, 7), cell] as const))
        daily.forEach(day => {
          const cell = byMonth.get(day.date.slice(0, 7))
          if (cell && day.date >= start && day.date <= end) cell.completed += day.completed
        })
      }
      return cells
    }

    for (let date = start; date <= end; date = shiftDate(date, 1)) {
      if (unit !== 'week' || date === start || weekday(date) === 0) {
        cells.push({ from: date, to: date, completed: 0 })
      }
      const cell = cells[cells.length - 1]
      cell.to = date
      cell.completed += daily.get(date)?.completed ?? 0
    }
    return cells
  }

  function summarize(period: OverviewPeriod, start: string): PeriodOverview {
    const dayCount = daysBetween(start, today) + 1
    const previousStart = period === 'all' ? null : shiftDate(start, -dayCount)
    const byHour = period === 'today' || (period === 'custom' && dayCount === 1)
    const activityUnit: ActivityUnit = byHour ? 'hour' : period === 'year' || period === 'all' || dayCount > 120 ? 'month' : dayCount > 31 ? 'week' : 'day'
    const count = byHour ? 24 : Math.min(dayCount, 12)
    const hours = Array<number>(24).fill(0)
    const counts = Array<number>(count).fill(0)
    const previous = Array<number>(count).fill(0)
    const buckets = Array.from({ length: count }, (_, i) => {
      const first = byHour ? 0 : Math.ceil(i * dayCount / count)
      const after = byHour ? 1 : Math.ceil((i + 1) * dayCount / count)
      return { from: shiftDate(start, first), to: shiftDate(start, after - 1), days: after - first,
        minutes: 0, completed: 0, activeDays: 0, bestMinutes: 0 }
    })
    let minutes = 0, sessions = 0, completed = 0, activeDays = 0, previousMinutes = 0
    let previousCompleted = 0
    let bestDay: FocusDay | null = null
    daily.forEach(day => {
      if (day.date < start) {
        if (previousStart && day.date >= previousStart) {
          const offset = daysBetween(previousStart, day.date)
          previousMinutes += day.minutes
          previousCompleted += day.completed
          if (!byHour) previous[Math.floor(offset * count / dayCount)] += day.minutes
        }
        return
      }
      minutes += day.minutes
      sessions += day.sessions
      completed += day.completed
      activeDays++
      if (!bestDay || day.minutes > bestDay.minutes || (day.minutes === bestDay.minutes && day.date < bestDay.date)) bestDay = day
      if (!byHour) {
        const index = Math.floor(daysBetween(start, day.date) * count / dayCount)
        const bucket = buckets[index]
        bucket.minutes += day.minutes
        bucket.completed += day.completed
        bucket.activeDays++
        bucket.bestMinutes = Math.max(bucket.bestMinutes, day.minutes)
      }
      hoursByDay.get(day.date)?.forEach((value, hour) => { hours[hour] += value })
    })
    if (byHour) {
      const yesterdayHours = previousStart ? hoursByDay.get(previousStart) : undefined
      todayHours.forEach((hour, i) => {
        buckets[i].minutes = hour.minutes
        buckets[i].completed = hour.completed
        buckets[i].bestMinutes = hour.bestMinutes
        counts[i] = hour.sessions
        previous[i] = yesterdayHours?.[i] ?? 0
      })
    }
    const changes = pro ? buckets.map((bucket, i) => {
      if (previousStart) return percentChange(bucket.minutes, previous[i])
      // All time has no preceding period. Compare daily averages of adjacent intervals.
      const prior = buckets[i - 1]
      return prior ? percentChange(bucket.minutes / bucket.days, prior.minutes / prior.days) : null
    }) : []
    // All time compares daily averages because its two latest intervals can have different lengths.
    const growthPeriods = previousStart ? [
      { from: start, to: today, minutes },
      { from: previousStart, to: shiftDate(start, -1), minutes: previousMinutes },
    ] : buckets.slice(-2).reverse().map(bucket => ({
      from: bucket.from, to: bucket.to, minutes: bucket.minutes / bucket.days,
    }))
    return {
      start, end: today, dayCount, activityUnit, minutes, completed, activeDays, bestDay, buckets,
      ...((period === 'month' || (period === 'custom' && dayCount === 30)) && { dailyFocus: focusDays(start, dayCount) }),
      completedDelta: previousStart ? completed - previousCompleted : null,
      sessionActivity: sessionActivity(period, activityUnit, start, today),
      change: percentChange(growthPeriods[0].minutes, growthPeriods[1]?.minutes ?? 0),
      insights: pro ? {
        score: focusScore(activeDays, dayCount, completed, sessions),
        average: byHour ? (sessions ? minutes / sessions : null) : minutes / dayCount,
        peak: peakFocusHour(hours), hours,
        averages: buckets.map((bucket, i) => {
          const divisor = byHour ? counts[i] : bucket.days
          return divisor ? bucket.minutes / divisor : null
        }),
        changes, growthPeriods,
      } : null,
    }
  }

  const periods: FocusOverviewData['periods'] = { today: summarize('today', today) }
  if (pro && customStart) {
    periods.custom = summarize('custom', customStart)
  } else if (pro) {
    periods.week = summarize('week', shiftDate(today, -6))
    periods.month = summarize('month', shiftDate(today, -29))
    periods.threeMonths = summarize('threeMonths', shiftDate(today, -89))
    periods.year = summarize('year', yearBoundaries[0])
    periods.all = summarize('all', firstDay)
  }
  const streakDays = focusDays(shiftDate(today, -6), 7)
  return { periods, streakDays, bestStreak, longestToday }
}
