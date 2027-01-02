import { getEffectiveMinutes, getSessionAttributionDate, type SessionForStats } from '@/lib/sessionStats'
import { originalStatus } from '@/lib/timeEntries'

// One shared rule for which sessions belong to local 2026 and how long they lasted.
export function yearSessions<T extends SessionForStats>(sessions: T[], timezone: string, now = new Date()) {
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  })
  return sessions.flatMap(session => {
    const status = originalStatus(session.status ?? '')
    if (status !== 'COMPLETED' && status !== 'CANCELLED') return []
    if (session.type !== 'WORK' && session.type !== 'TIME_TRACKING') return []
    const at = getSessionAttributionDate(session)
    const minutes = getEffectiveMinutes(session)
    if (!Number.isFinite(at.getTime()) || at > now || !Number.isFinite(minutes) || minutes <= 0) return []
    const { year, month, day, hour, minute } = Object.fromEntries(clock.formatToParts(at).map(p => [p.type, p.value]))
    return year === '2026' ? [{ session, at: at.getTime(), date: [year, month, day].join('-'), time: hour + ':' + minute, minutes }] : []
  }).sort((a, b) => a.at - b.at || a.minutes - b.minutes)
}
