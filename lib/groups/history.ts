import { focusInterval, focusedMs, type GroupPlan, type Progress } from './schedule'
import type { GroupHistory } from './types'

const MINUTE = 60_000
const RECENT = 24
const COMPANIONS = 5
/** Averages of fewer days than this say nothing. */
const DAYS = 5

export type HistoryPerson = { id: string; username: string; displayName: string | null; avatarUrl: string | null; guest: boolean }
export type HistorySession = {
  id: string
  title: string | null
  plan: GroupPlan
  mine: Progress
  others: (Progress & { person: HistoryPerson })[]
}

/** How long two members focused at the same time. */
export function sharedMs(plan: GroupPlan, a: Progress, b: Progress, now: number) {
  let total = 0
  for (let round = Math.max(a.first, b.first); round <= Math.min(a.round, b.round); round++) {
    const [one, two] = [focusInterval(plan, a, round, now), focusInterval(plan, b, round, now)]
    total += Math.max(0, Math.min(one.end, two.end) - Math.max(one.start, two.start))
  }
  return total
}

/** Average focus on days with and without a group, once there are enough of both. */
export function compareDays(daily: Map<string, number>, groupDays: Set<string>): GroupHistory['days'] {
  const first = Array.from(groupDays).sort()[0]
  const days = Array.from(daily).filter(([day, minutes]) => day >= first && minutes > 0)
  const minutes = (group: boolean) => days.filter(([day]) => groupDays.has(day) === group).map(([, value]) => value)
  const [together, alone] = [minutes(true), minutes(false)]
  if (together.length < DAYS || alone.length < DAYS) return null
  const average = (values: number[]) => Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
  return { group: average(together), other: average(alone) }
}

/** What a person did in groups. Sessions come oldest first; ones without any focus do not count. */
export function summarizeGroups(sessions: HistorySession[], now: number): Omit<GroupHistory, 'days'> {
  const people = new Map<string, { person: HistoryPerson; sessions: number; ms: number }>()
  let ms = 0
  const attended = sessions.flatMap(({ id, title, plan, mine, others }) => {
    const focused = focusedMs(plan, mine, now)
    if (focused < MINUTE) return []
    ms += focused
    const company = others.flatMap(other => {
      const shared = sharedMs(plan, mine, other, now)
      if (shared < MINUTE) return []
      const known = people.get(other.person.id) ?? { person: other.person, sessions: 0, ms: 0 }
      known.sessions++
      known.ms += shared
      people.set(other.person.id, known)
      return [other.person]
    })
    return [{ id, title, startsAt: plan.startsAt, ms: focused, company }]
  })
  const nameOf = (person: HistoryPerson) => person.displayName?.trim() || person.username
  return {
    ms, sessions: attended.length, people: people.size,
    recent: attended.slice(-RECENT).map(({ company, ...session }) => {
      const named = company.filter(person => !person.guest)
      const regular = named.map(person => people.get(person.id)!).sort((a, b) => b.sessions - a.sessions || b.ms - a.ms)[0]
      return {
        ...session, others: company.length, names: named.slice(0, 3).map(nameOf),
        regular: regular && regular.sessions > 1 ? { name: nameOf(regular.person), sessions: regular.sessions } : null,
      }
    }),
    // A guest's ID also signs that guest in, so guests are only counted.
    companions: Array.from(people.values()).filter(({ person }) => !person.guest)
      .sort((a, b) => b.ms - a.ms || b.sessions - a.sessions).slice(0, COMPANIONS)
      .map(({ person: { guest, ...person }, ...rest }) => ({ ...person, ...rest })),
  }
}
