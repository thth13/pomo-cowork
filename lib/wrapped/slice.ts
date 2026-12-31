import type { SessionForStats } from '@/lib/sessionStats'
import { getEffectiveMinutes } from '@/lib/sessionStats'
import { yearSessions } from './year'

export const FRIEND_LIMIT = 4
export const OTHERS = 4
export const ALONE = 5
export const PROJECT_LIMIT = 5

// One seed per session. Project names go only to their owner; tasks and identifiers stay on the server.
export interface Seed {
  day: number // 0 = January 1
  start: number // local minutes after midnight
  minutes: number
  plan: number | null // null for the stopwatch, which has no planned end
  stopped: boolean
  who: number // 0–3 friends, then OTHERS or ALONE
  project: number // index in projects, PROJECT_LIMIT for smaller ones, -1 without a project
}
export interface YearSlice {
  seeds: Seed[]
  friends: string[]
  projects: string[] // most focus time first
  company: boolean // false when presence could not be compared
}
export interface TimedSession extends SessionForStats { id: string; startedAt: Date; project?: { key: string; name: string } | null }
export interface FriendHistory { name: string; since: Date; sessions: (SessionForStats & { startedAt: Date })[] }

const DAY = 86400000
const YEAR_START = Date.UTC(2026, 0, 1)
export const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
export const MONTH_START = MONTH_DAYS.map((_, m) => MONTH_DAYS.slice(0, m).reduce((a, b) => a + b, 0))
export const monthOf = (day: number) => {
  let m = 11
  while (MONTH_START[m] > day) m--
  return m
}
export const weekOf = (day: number) => Math.min(51, Math.floor(day / 7))
export const dayDate = (day: number) => new Date(YEAR_START + day * DAY + DAY / 2)

// Resuming shifts startedAt forward by the pause, so this is the time actually worked.
const span = (session: SessionForStats & { startedAt: Date }) => {
  const from = session.startedAt.getTime()
  return { from, to: from + getEffectiveMinutes(session) * 60000 }
}

export function buildYearSlice(
  sessions: TimedSession[], timezone: string, friends: FriendHistory[], shared: Set<string> | null, now = new Date(),
): YearSlice | null {
  const rows = yearSessions(sessions, timezone, now)
  if (!rows.length) return null
  const mine = rows.map(row => span(row.session))
  const order = mine.map((_, i) => i).sort((a, b) => mine[a].from - mine[b].from)
  const best = mine.map(() => ({ friend: -1, overlap: 0 }))
  friends.forEach((friend, index) => {
    const theirs = friend.sessions.filter(s => s.startedAt >= friend.since).map(span).sort((a, b) => a.from - b.from)
    let first = 0
    for (const i of order) {
      const { from, to } = mine[i]
      while (first < theirs.length && theirs[first].to <= from) first++
      let overlap = 0
      for (let k = first; k < theirs.length && theirs[k].from < to; k++) {
        overlap += Math.max(0, Math.min(to, theirs[k].to) - Math.max(from, theirs[k].from))
      }
      // Someone counts as company when they worked through at least half of the session.
      if (overlap * 2 >= to - from && overlap > best[i].overlap) best[i] = { friend: index, overlap }
    }
  })
  const time = friends.map((_, f) => rows.reduce((sum, row, i) => sum + (best[i].friend === f ? row.minutes : 0), 0))
  const top = time.map((_, f) => f).filter(f => time[f] > 0).sort((a, b) => time[b] - time[a]).slice(0, FRIEND_LIMIT)
  const projects = new Map<string, { name: string; minutes: number }>()
  rows.forEach(({ session: { project }, minutes }) => {
    if (!project) return
    const entry = projects.get(project.key) ?? { name: project.name, minutes: 0 }
    entry.minutes += minutes
    projects.set(project.key, entry)
  })
  const ranked = Array.from(projects.entries()).sort((a, b) => b[1].minutes - a[1].minutes).slice(0, PROJECT_LIMIT)
  const keys = ranked.map(([key]) => key)
  return {
    projects: ranked.map(([, project]) => project.name),
    friends: top.map(f => friends[f].name),
    company: shared !== null,
    seeds: rows.map((row, i) => {
      const [hour, minute] = row.time.split(':').map(Number)
      const plan = row.session.type === 'WORK' ? Math.round(row.session.duration) : null
      const friend = top.indexOf(best[i].friend)
      const project = row.session.project ? keys.indexOf(row.session.project.key) : -1
      return {
        day: Math.round((Date.parse(row.date) - YEAR_START) / DAY), start: hour * 60 + minute, minutes: row.minutes, plan,
        stopped: plan !== null && row.session.status === 'CANCELLED' && row.minutes < plan,
        who: friend >= 0 ? friend : best[i].friend >= 0 || shared?.has(row.session.id) ? OTHERS : ALONE,
        project: row.session.project && project < 0 ? PROJECT_LIMIT : project,
      }
    }),
  }
}

export type Variety = 'tim' | 'krim' | 'sun' | 'brandy' | 'marzano' | 'zebra'
const peak = (values: number[]) => values.indexOf(Math.max(...values))

export function summarizeSlice({ seeds, friends, projects, company }: YearSlice) {
  const sum = (test: (seed: Seed) => boolean) => seeds.reduce((total, seed) => total + (test(seed) ? seed.minutes : 0), 0)
  const count = (test: (seed: Seed) => boolean) => seeds.filter(test).length
  const total = sum(() => true)
  const months = MONTH_DAYS.map((_, m) => sum(seed => monthOf(seed.day) === m))
  const hours = Array.from({ length: 24 }, (_, h) => count(seed => Math.floor(seed.start / 60) === h))
  const days = Array.from(new Set(seeds.map(seed => seed.day))).sort((a, b) => a - b)
  let from = days[0], streak: [number, number] = [from, from]
  days.forEach((day, i) => {
    if (i && day !== days[i - 1] + 1) from = day
    if (day - from > streak[1] - streak[0]) streak = [from, day]
  })
  const timers = count(seed => seed.plan !== null), stopped = seeds.filter(seed => seed.stopped)
  const stops = Array<number>(183).fill(0)
  stopped.forEach(seed => { stops[Math.min(seed.minutes, 181)]++ })
  const near = stops.map((n, i) => i && i < 182 ? stops[i - 1] + n + stops[i + 1] : 0)
  // Neighbours smooth the count. The minute with the most stops of its own wins a tie.
  const minute = peak(near.map((n, i) => n * seeds.length * 2 + stops[Math.min(i, 182)]))
  // A few scattered stops are not a pattern.
  const pattern = near[minute] >= 6 && near[minute] * 4 >= stopped.length
  const past = seeds.filter(seed => seed.plan !== null && seed.plan > minute + 1 && seed.minutes > minute + 1)
  // The day turns at 4 am, so a 1 am session is a late finish and not an early start.
  const shifted = seeds.map(seed => (seed.start + 1200) % 1440)
  // The calendar week chart has 52 bars. The last one also holds December 31.
  const weeks = Array<number>(52).fill(0)
  seeds.forEach(seed => { weeks[weekOf(seed.day)] += seed.minutes })
  const longest = seeds.reduce((a, b) => b.minutes > a.minutes ? b : a)
  const sorted = seeds.map(seed => seed.minutes).sort((a, b) => a - b)
  const topDays = seeds.filter(seed => seed.project === 0).map(seed => seed.day)
  const nights = count(seed => seed.start >= 1200 || seed.start < 240) / seeds.length
  const variety: Variety = seeds.length < 30 ? 'tim' : nights >= .4 ? 'krim'
    : count(seed => seed.minutes < 20) * 2 >= seeds.length ? 'sun' : count(seed => seed.minutes >= 45) * 2 >= seeds.length ? 'brandy'
      : days.length >= 150 ? 'marzano' : 'zebra'
  return {
    total, sessions: seeds.length, months, topMonth: peak(months), hour: peak(hours), hourCount: Math.max(...hours),
    earliest: (Math.min(...shifted) + 240) % 1440, latest: (Math.max(...shifted) + 240) % 1440,
    days: days.length, streak, timers, stopped: stopped.length, finished: timers - stopped.length,
    weak: pattern ? {
      minute, count: near[minute], beyond: minute + 1,
      finished: past.length ? Math.round(past.filter(seed => !seed.stopped).length / past.length * 100) : null,
    } : null,
    company: company ? Math.round((1 - sum(seed => seed.who === ALONE) / total) * 100) : null,
    groups: [0, 1, 2, 3, OTHERS, ALONE].map(who => ({ who, name: friends[who] as string | undefined, count: count(s => s.who === who), minutes: sum(s => s.who === who) }))
      .filter(group => group.count > 0),
    weeks, topWeek: peak(weeks), topMonthSessions: count(seed => monthOf(seed.day) === peak(months)),
    longest, longestTimes: count(seed => seed.minutes === longest.minutes), typical: sorted[Math.floor(sorted.length / 2)],
    projects: [...projects, undefined].map((name, i) => ({ id: name === undefined ? PROJECT_LIMIT : i, name, minutes: sum(seed => seed.project === (name === undefined ? PROJECT_LIMIT : i)) }))
      .filter(project => project.minutes > 0),
    projectMinutes: sum(seed => seed.project >= 0),
    projectSpan: topDays.length ? [Math.min(...topDays), Math.max(...topDays)] as [number, number] : null,
    nights: Math.round(nights * 100), variety,
  }
}
export type SliceSummary = ReturnType<typeof summarizeSlice>

export const sliceScenes = ['wind', 'slice', 'year', 'hours', 'vine', 'longest', 'minute', 'project', 'company', 'packet'] as const
export type SceneId = (typeof sliceScenes)[number]
export const scenesFor = (summary: SliceSummary): SceneId[] =>
  sliceScenes.filter(id => id === 'minute' ? summary.timers > 0 : id === 'project' ? summary.projects.length > 0 : id === 'company' ? summary.company !== null : true)
