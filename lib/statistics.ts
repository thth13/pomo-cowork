import { getEffectiveMinutes, getSessionAttributionDate, getSessionEnd, type SessionForStats } from '@/lib/sessionStats'
import { getRankProgress } from '@/lib/ranks'
import { shiftDate, weekday, weekStart } from '@/lib/calendar'
import { buildFocusOverview, focusScore, peakFocusHour, type CustomOverviewData, type FocusBucket, type FocusOverviewData, type OverviewRange } from '@/lib/focusOverview'

export { shiftDate } from '@/lib/calendar'

export interface StatisticsSession extends SessionForStats {
  id: string
  originalStartedAt?: Date | string | null
  type: string
  status: string
  task: string
  workProjectId?: string | null
  projectName?: string | null
}

export interface FocusDay { date: string; minutes: number; sessions: number; completed: number }
export const FOCUS_WINDOW_HOURS = 3
export interface FocusWeek { minutes: number; sessions: number; completed: number; activeDays: number; average: number; score: number }
export interface FocusProject { name: string | null; minutes: number; sessions: number; share: number; other?: boolean }
export interface FocusRecord { kind: 'session' | 'day' | 'streak' | 'week'; value: number; date: string | null; isNew: boolean }
export interface FocusTimelineSession { id: string; task: string; start: string; end: string; startMinute: number; endMinute: number; minutes: number }
export interface StatisticsDetails {
  days: FocusDay[]
  week: FocusDay[]
  previousWeek: FocusDay[]
  month: { minutes: number; sessions: number }
  dna: { periods: number[]; peakHour: number | null; averageSession: number; averageBreak: number | null; bestWeekday: number | null }
  records: FocusRecord[]
  projects: FocusProject[]
  timeline: FocusTimelineSession[]
}
export interface StatisticsData {
  source: 'sessions'
  generatedAt: string
  timezone: string
  today: string
  weekStart: string
  access: 'basic' | 'pro'
  summary: {
    totalMinutes: number
    totalSessions: number
    completedSessions: number
    currentStreak: number
    today: FocusDay
    recentWindowMinutes: number[]
    latestSession: { at: number; task: string; minutes: number } | null
    thisWeek: FocusWeek
    lastWeek: FocusWeek
    rank: ReturnType<typeof getRankProgress>
  }
  details: StatisticsDetails | null
}

type BasicStatisticsData = Omit<StatisticsData, 'access' | 'summary' | 'details'> & {
  access: 'basic'
  summary: Omit<StatisticsData['summary'], 'thisWeek' | 'lastWeek'>
  details: null
}
export type DashboardStatisticsData = (StatisticsData | BasicStatisticsData) & { overview: FocusOverviewData }
const emptyDay = (date: string): FocusDay => ({ date, minutes: 0, sessions: 0, completed: 0 })

export function currentFocusStreak(daily: ReadonlyMap<string, unknown>, today: string) {
  let streak = 0
  let cursor = daily.has(today) ? today : shiftDate(today, -1)
  while (daily.has(cursor)) {
    streak++
    cursor = shiftDate(cursor, -1)
  }
  return streak
}

export function summarizeWeek(days: FocusDay[]): FocusWeek {
  const minutes = days.reduce((sum, day) => sum + day.minutes, 0)
  const sessions = days.reduce((sum, day) => sum + day.sessions, 0)
  const completed = days.reduce((sum, day) => sum + day.completed, 0)
  const activeDays = days.filter((day) => day.minutes > 0).length
  return {
    minutes, sessions, completed, activeDays,
    average: sessions ? Math.round(minutes / sessions) : 0,
    // A transparent habit indicator, not a clinical/productivity assessment.
    score: focusScore(activeDays, 7, completed, sessions),
  }
}

export function buildStatistics(sessions: StatisticsSession[], experience: number, timezone: string, now?: Date): StatisticsData
export function buildStatistics(sessions: StatisticsSession[], experience: number, timezone: string, now: Date, access: 'pro' | 'basic'): DashboardStatisticsData
export function buildStatistics(sessions: StatisticsSession[], experience: number, timezone: string, now: Date, access: 'pro', range: OverviewRange): CustomOverviewData
export function buildStatistics(sessions: StatisticsSession[], experience: number, timezone: string, now = new Date(), access?: 'pro' | 'basic', range?: OverviewRange): StatisticsData | DashboardStatisticsData | CustomOverviewData {
  const dateFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const timeFormatter = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const dateKey = (date: Date) => {
    const parts = dateFormatter.formatToParts(date)
    return ['year', 'month', 'day'].map((type) => parts.find((part) => part.type === type)!.value).join('-')
  }
  const minuteOfDay = (date: Date) => {
    const [hour, minute] = timeFormatter.format(date).split(':').map(Number)
    return hour * 60 + minute
  }
  const today = range?.to ?? dateKey(now)
  const monday = weekStart(today)
  const recentStart = shiftDate(today, -27)
  const recentWindowMinutes = Array<number>(24 / FOCUS_WINDOW_HOURS).fill(0)
  let latestSession: StatisticsData['summary']['latestSession'] = null
  const daily = new Map<string, FocusDay>()
  const hoursByDay = new Map<string, number[]>()
  const todayHours: FocusBucket[] = Array.from({ length: 24 }, () => ({ minutes: 0, completed: 0, sessions: 0, bestMinutes: 0 }))
  const completionsByHour = Array<number>(24).fill(0)
  let longestToday: FocusOverviewData['longestToday'] = null
  const projects = new Map<string, FocusProject>()
  const hours = Array<number>(24).fill(0)
  const weekdays = Array<number>(7).fill(0)
  const periods = [0, 0, 0, 0] // 06–12, 12–18, 18–24, 00–06; night is never hidden.
  const timeline: FocusTimelineSession[] = []
  let totalMinutes = 0, totalSessions = 0, completedSessions = 0, breakMinutes = 0, breaks = 0
  let longestSession = 0, longestSessionDate: string | null = null, previousLongestSession = 0

  for (const session of sessions) {
    if (session.status !== 'COMPLETED' && session.status !== 'CANCELLED') continue
    const start = session.startedAt instanceof Date ? session.startedAt : new Date(session.startedAt)
    const date = getSessionAttributionDate(session)
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(date.getTime()) || date > now) continue
    const minutes = getEffectiveMinutes(session)
    if (!Number.isFinite(minutes) || minutes <= 0) continue
    if (session.type === 'SHORT_BREAK' || session.type === 'LONG_BREAK') {
      breakMinutes += minutes
      breaks++
      continue
    }
    if (session.type !== 'WORK' && session.type !== 'TIME_TRACKING') continue
    const completed = session.status === 'COMPLETED' || session.type === 'TIME_TRACKING'
    const key = dateKey(date)
    if (key > today) continue
    const day = daily.get(key) ?? emptyDay(key)
    day.minutes += minutes
    day.sessions++
    day.completed += Number(completed)
    daily.set(key, day)
    totalMinutes += minutes
    totalSessions++
    completedSessions += Number(completed)
    const hour = Math.floor(minuteOfDay(start) / 60)
    const originalStart = session.originalStartedAt ? new Date(session.originalStartedAt) : start
    const startHour = originalStart.getTime() === start.getTime() ? hour : Math.floor(minuteOfDay(originalStart) / 60)
    if (access === 'pro' || (access && key === today)) {
      const dayHours = hoursByDay.get(key) ?? Array<number>(24).fill(0)
      dayHours[startHour] += minutes
      hoursByDay.set(key, dayHours)
    }
    if (access && key === today) {
      const bucket = todayHours[startHour]
      bucket.minutes += minutes
      bucket.sessions++
      bucket.completed += Number(completed)
      // Count completions in the same local hour and day as the session's attribution date.
      if (completed) completionsByHour[Math.floor(minuteOfDay(date) / 60)]++
      bucket.bestMinutes = Math.max(bucket.bestMinutes, minutes)
      if (!longestToday || minutes > longestToday.minutes) longestToday = { minutes, start: originalStart.toISOString() }
    }
    if (key >= recentStart && originalStart <= now && dateKey(originalStart) >= recentStart) {
      recentWindowMinutes[Math.floor(startHour / FOCUS_WINDOW_HOURS)] += minutes
    }
    if (!latestSession || date.getTime() > latestSession.at) {
      latestSession = { at: date.getTime(), task: session.task.trim() || session.projectName?.trim() || '', minutes }
    }
    if (access === 'basic' || range) continue
    hours[hour] += minutes
    periods[hour < 6 ? 3 : hour < 12 ? 0 : hour < 18 ? 1 : 2] += minutes
    weekdays[weekday(key)] += minutes
    const name = (session.projectName ?? session.task).trim()
    const projectKey = session.workProjectId ?? name
    const project = projects.get(projectKey) ?? { name: name || null, minutes: 0, sessions: 0, share: 0 }
    project.minutes += minutes
    project.sessions++
    projects.set(projectKey, project)
    if (minutes > longestSession) { longestSession = minutes; longestSessionDate = key }
    if (key < monday) previousLongestSession = Math.max(previousLongestSession, minutes)

    const end = getSessionEnd(session) ?? new Date(start.getTime() + minutes * 60_000)
    // Span shows the actual recorded window, including pauses. Midnight sessions are clipped.
    if (dateKey(start) <= today && dateKey(end) >= today && end > start) {
      timeline.push({
        id: session.id, task: session.task, start: start.toISOString(), end: end.toISOString(), minutes,
        startMinute: dateKey(start) < today ? 0 : minuteOfDay(start),
        endMinute: dateKey(end) > today ? 1440 : minuteOfDay(end),
      })
    }
  }

  const activeDates = Array.from(daily.keys()).sort()
  let longestStreak = 0, run = 0, lastDate: string | null = null, streakDate: string | null = null, previousLongestStreak = 0
  for (const key of activeDates) {
    run = lastDate && shiftDate(lastDate, 1) === key ? run + 1 : 1
    if (run > longestStreak) { longestStreak = run; streakDate = key }
    if (key < monday) previousLongestStreak = Math.max(previousLongestStreak, run)
    lastDate = key
  }
  const currentStreak = currentFocusStreak(daily, today)
  const base = { source: 'sessions' as const, generatedAt: now.toISOString(), timezone, today, weekStart: monday }
  const summary = { totalMinutes, totalSessions, completedSessions, currentStreak, today: daily.get(today) ?? emptyDay(today),
    recentWindowMinutes, latestSession, rank: getRankProgress(experience) }
  const overview = access && buildFocusOverview({ daily, hoursByDay, todayHours, completionsByHour, today, customStart: range?.from,
    pro: access === 'pro', bestStreak: longestStreak, longestToday })
  if (range && overview?.periods.custom) {
    return { stats: overview.periods.custom, currentStreak, bestStreak: longestStreak, streakDays: overview.streakDays, longestToday }
  }
  if (access === 'basic' && overview) return { ...base, access, summary, details: null, overview }
  const weeklyTotals = new Map<string, number>()
  let bestDay: FocusDay | null = null, previousBestDay = 0
  for (const day of Array.from(daily.values())) {
    if (!bestDay || day.minutes > bestDay.minutes) bestDay = day
    if (day.date < monday) previousBestDay = Math.max(previousBestDay, day.minutes)
    const start = weekStart(day.date)
    weeklyTotals.set(start, (weeklyTotals.get(start) ?? 0) + day.minutes)
  }
  const bestWeek = Array.from(weeklyTotals.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]
  const previousBestWeek = Array.from(weeklyTotals.entries()).reduce((best, [date, minutes]) => date < monday ? Math.max(best, minutes) : best, 0)
  const week = Array.from({ length: 7 }, (_, i) => daily.get(shiftDate(monday, i)) ?? emptyDay(shiftDate(monday, i)))
  const previousWeek = Array.from({ length: 7 }, (_, i) => daily.get(shiftDate(monday, i - 7)) ?? emptyDay(shiftDate(monday, i - 7)))
  const monthDays = Array.from(daily.values()).filter((day) => day.date.startsWith(today.slice(0, 7)))
  const sortedProjects = Array.from(projects.values()).sort((a, b) => b.minutes - a.minutes)
  const visibleProjects = sortedProjects.slice(0, 5)
  if (sortedProjects.length > 5) visibleProjects.push({ name: null, other: true, minutes: sortedProjects.slice(5).reduce((sum, p) => sum + p.minutes, 0), sessions: sortedProjects.slice(5).reduce((sum, p) => sum + p.sessions, 0), share: 0 })

  return {
    ...base, access: 'pro', ...(overview && { overview }),
    summary: {
      ...summary, thisWeek: summarizeWeek(week), lastWeek: summarizeWeek(previousWeek),
    },
    details: {
      days: Array.from({ length: 365 }, (_, i) => { const date = shiftDate(today, i - 364); return daily.get(date) ?? emptyDay(date) }),
      week, previousWeek,
      month: { minutes: monthDays.reduce((sum, day) => sum + day.minutes, 0), sessions: monthDays.reduce((sum, day) => sum + day.sessions, 0) },
      dna: { periods, peakHour: peakFocusHour(hours), averageSession: totalSessions ? Math.round(totalMinutes / totalSessions) : 0, averageBreak: breaks ? Math.round(breakMinutes / breaks) : null, bestWeekday: totalMinutes ? weekdays.indexOf(Math.max(...weekdays)) : null },
      records: [
        { kind: 'session', value: longestSession, date: longestSessionDate, isNew: longestSession > previousLongestSession && previousLongestSession > 0 },
        { kind: 'day', value: bestDay?.minutes ?? 0, date: bestDay?.date ?? null, isNew: (bestDay?.minutes ?? 0) > previousBestDay && previousBestDay > 0 },
        { kind: 'streak', value: longestStreak, date: streakDate, isNew: longestStreak > previousLongestStreak && previousLongestStreak > 0 },
        { kind: 'week', value: bestWeek?.[1] ?? 0, date: bestWeek?.[0] ?? null, isNew: (bestWeek?.[1] ?? 0) > previousBestWeek && previousBestWeek > 0 },
      ],
      projects: visibleProjects.map((project) => ({ ...project, share: totalMinutes ? project.minutes / totalMinutes * 100 : 0 })),
      timeline: timeline.sort((a, b) => a.start.localeCompare(b.start)),
    },
  }
}
