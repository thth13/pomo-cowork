import { weekday } from '@/lib/calendar'
import { getEffectiveMinutes, getSessionAttributionDate, type SessionForStats } from '@/lib/sessionStats'

export interface YearReport {
  first: { date: string; time: string; minutes: number }
  minutes: number
  sessions: number
  // Chronological weights for the sky. Dates and session times stay out of the poster.
  stars: number[]
  weekdays: number[]
  repeatDays: number
  extraMinutes: number
  milestone: { minutes: number; date: string; session: number } | null
  comeback: { from: string; to: string; skipped: number; minutes: number } | null
  lengths: [number, number, number]
}

// One shared rule for which sessions belong to local 2026 and how long they lasted.
export function yearSessions<T extends SessionForStats>(sessions: T[], timezone: string, now = new Date()) {
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  })
  return sessions.flatMap(session => {
    if (session.status !== 'COMPLETED' && session.status !== 'CANCELLED') return []
    if (session.type !== 'WORK' && session.type !== 'TIME_TRACKING') return []
    const at = getSessionAttributionDate(session)
    const minutes = getEffectiveMinutes(session)
    if (!Number.isFinite(at.getTime()) || at > now || !Number.isFinite(minutes) || minutes <= 0) return []
    const { year, month, day, hour, minute } = Object.fromEntries(clock.formatToParts(at).map(p => [p.type, p.value]))
    return year === '2026' ? [{ session, at: at.getTime(), date: [year, month, day].join('-'), time: hour + ':' + minute, minutes }] : []
  }).sort((a, b) => a.at - b.at || a.minutes - b.minutes)
}

export function buildYearReport(sessions: SessionForStats[], timezone: string, now = new Date()): YearReport | null {
  const starts = yearSessions(sessions, timezone, now)
  if (!starts.length) return null

  const { date, time, minutes: firstMinutes } = starts[0]
  const report: YearReport = {
    first: { date, time, minutes: firstMinutes }, minutes: 0, sessions: starts.length,
    stars: [], weekdays: Array(7).fill(0), repeatDays: 0, extraMinutes: 0,
    lengths: [0, 0, 0], comeback: null, milestone: null,
  }
  const thresholds = [1, 5, 10, 25, 50, 100, 250, 500, 1000, 2000, 3000, 5000].map(h => h * 60)
  let previous = '', dayCount = 0, next = 0
  for (let i = 0; i < starts.length; i++) {
    const { date, minutes } = starts[i]
    if (date !== previous) {
      // Subtract calendar keys, never elapsed hours across DST.
      if (previous) {
        const skipped = (Date.parse(date) - Date.parse(previous)) / 86400000 - 1
        if (skipped >= 7 && skipped > (report.comeback?.skipped ?? 0)) {
          report.comeback = { from: previous, to: date, skipped, minutes }
        }
      }
      previous = date
      dayCount = 0
      report.stars.push(0)
      report.weekdays[weekday(date)]++
    }
    if (dayCount === 1) report.repeatDays++
    if (dayCount > 0) report.extraMinutes += minutes
    dayCount++
    report.stars[report.stars.length - 1] += minutes
    report.lengths[minutes < 20 ? 0 : minutes < 45 ? 1 : 2]++
    report.minutes += minutes
    while (next < thresholds.length && report.minutes >= thresholds[next]) {
      if (i > 0) report.milestone = { minutes: thresholds[next], date, session: i + 1 }
      next++
    }
  }
  return report
}

// Each name describes an observed pattern. A small sample gets a neutral title.
export function starType(r: YearReport) {
  if (r.sessions < 3) return 'spark'
  if (r.repeatDays >= 2 && r.repeatDays * 2 >= r.stars.length) return 'binary'
  if (r.lengths[2] * 2 >= r.sessions) return 'pulsar'
  if (r.lengths[0] * 2 >= r.sessions) return 'meteor'
  if (r.lengths[1] * 2 >= r.sessions) return 'beacon'
  return 'prism'
}

export function quizDays(r: YearReport) {
  const days = r.weekdays.map((count, i) => ({ count, i })).filter(d => d.count > 0).sort((a, b) => b.count - a.count)
  if (days.length < 3 || days[0].count === days[1].count) return null
  return { answer: days[0].i, choices: days.slice(0, 3).map(d => d.i).sort((a, b) => a - b) }
}

export function chaptersFor(r: YearReport) {
  return ['cover', 'first', ...(quizDays(r) ? ['quiz'] : []), ...(r.extraMinutes ? ['encore'] : []),
    ...(r.comeback ? ['return'] : []), ...(r.milestone ? ['milestone'] : []), 'map', 'final']
}
