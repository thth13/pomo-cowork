// The whole group follows one schedule that is fixed when the session is planned.
// The server and every browser derive the same phase from it, so nothing has to advance the timer.

const MINUTE = 60_000
/** The door opens this long before the start. */
const EARLY_MS = 5 * MINUTE

export type GroupPlan = { startsAt: number; minutes: number; rounds: number; rest: number }

export type Progress = {
  /** The round this member starts with. */
  first: number
  /** The last round this member takes part in, 0 before the check-in. */
  round: number
  entered: number | null
  left: number | null
}

export type Phase = { phase: 'waiting' | 'focus' | 'break' | 'complete'; round: number; start: number; end: number }
/** missed: signed up but never checked in. */
export type Standing = 'waiting' | 'in' | 'finished' | 'left' | 'missed'

export const totalMinutes = (plan: Omit<GroupPlan, 'startsAt'>) => plan.rounds * plan.minutes + (plan.rounds - 1) * plan.rest
export const roundStart = (plan: GroupPlan, round: number) => plan.startsAt + (round - 1) * (plan.minutes + plan.rest) * MINUTE
export const roundEnd = (plan: GroupPlan, round: number) => roundStart(plan, round) + plan.minutes * MINUTE
export const sessionEnd = (plan: GroupPlan) => roundEnd(plan, plan.rounds)

/** Check-in for a round opens with the break before it. */
export const opensAt = (plan: GroupPlan, round: number) => round === 1 ? plan.startsAt - EARLY_MS : roundEnd(plan, round - 1)
/** Latecomers to a later round have had the break to come in. */
export const closesAt = (plan: GroupPlan, round: number) =>
  roundStart(plan, round) + Math.min(round === 1 ? 10 : 5, Math.floor(plan.minutes / 2)) * MINUTE

export function phaseAt(plan: GroupPlan, now: number): Phase {
  if (now < plan.startsAt) return { phase: 'waiting', round: 1, start: opensAt(plan, 1), end: plan.startsAt }
  const end = sessionEnd(plan)
  if (now >= end) return { phase: 'complete', round: plan.rounds, start: end, end }
  const round = Math.floor((now - plan.startsAt) / ((plan.minutes + plan.rest) * MINUTE)) + 1
  if (now < roundEnd(plan, round)) return { phase: 'focus', round, start: roundStart(plan, round), end: roundEnd(plan, round) }
  return { phase: 'break', round, start: roundEnd(plan, round), end: roundStart(plan, round + 1) }
}

/** The round a newcomer would start with, or null once it is too late for all of them. */
export function joinRound(plan: GroupPlan, now: number) {
  for (let round = 1; round <= plan.rounds; round++) if (now < closesAt(plan, round)) return round
  return null
}

export function standing(plan: GroupPlan, member: Progress, now: number): Standing {
  if (member.left !== null) return 'left'
  // One check-in is enough for the whole session.
  if (member.round) return now >= sessionEnd(plan) ? 'finished' : 'in'
  return now >= closesAt(plan, member.first) ? 'missed' : 'waiting'
}

/** The round this member can confirm right now. */
export function checkInRound(plan: GroupPlan, member: Progress, now: number) {
  const { first, round, left } = member
  return left === null && !round && now >= opensAt(plan, first) && now < closesAt(plan, first) ? first : null
}

/** What a member has focused in one confirmed round. */
export function focusInterval(plan: GroupPlan, member: Progress, round: number, now: number) {
  const start = Math.max(roundStart(plan, round), round === member.first ? member.entered ?? 0 : 0)
  return { start, end: Math.max(start, Math.min(roundEnd(plan, round), now, member.left ?? Infinity)) }
}

export function focusedMs(plan: GroupPlan, member: Progress, now: number) {
  let total = 0
  for (let round = member.first; round <= member.round; round++) {
    const { start, end } = focusInterval(plan, member, round, now)
    total += end - start
  }
  return total
}

/** Without a goal of its own, a group aims for everything its members came for. */
export function groupProgress(plan: GroupPlan, members: Progress[], goalMinutes: number | null, now: number) {
  let done = 0, goal = 0, active = 0
  for (const member of members) {
    const state = standing(plan, member, now)
    done += focusedMs(plan, member, now)
    if (state !== 'missed') goal += (plan.rounds - member.first + 1) * plan.minutes * MINUTE
    if (state === 'in' || state === 'waiting' || state === 'finished') active++
  }
  return { done, goal: goalMinutes ? goalMinutes * MINUTE : goal, active }
}

/** The next moment at which a phase or a check-in window changes. */
export function nextChange(plan: GroupPlan, now: number) {
  const moments = [sessionEnd(plan)]
  for (let round = 1; round <= plan.rounds; round++) {
    moments.push(opensAt(plan, round), roundStart(plan, round), closesAt(plan, round))
  }
  const later = moments.filter(moment => moment > now)
  return later.length ? Math.min(...later) : null
}

/** What people may plan themselves. */
export const LIMITS = { minutes: [10, 90], rounds: [1, 6], rest: [3, 30], total: 240, ahead: 14 * 24 * 60 * MINUTE } as const

export function validPlan({ minutes, rounds, rest }: Omit<GroupPlan, 'startsAt'>) {
  const within = (value: number, [min, max]: readonly [number, number]) => Number.isInteger(value) && value >= min && value <= max
  return within(minutes, LIMITS.minutes) && within(rounds, LIMITS.rounds) && within(rest, LIMITS.rest) &&
    totalMinutes({ minutes, rounds, rest }) <= LIMITS.total
}

// Sessions Pomo runs itself, so there is always a next one to join. Times are UTC.
const OFFICIAL_EVERY_HOURS = 3
export const OFFICIAL_PLAN = { minutes: 25, rounds: 2, rest: 5 }

/** The address of an official session is known in advance, so an ad can be prepared for it. */
export const officialId = (startsAt: number) => `pomo-${new Date(startsAt).toISOString().slice(0, 13).replace(/\D/g, '')}`

export function officialStart(id: string, now: number) {
  const parts = /^pomo-(\d{4})(\d{2})(\d{2})(\d{2})$/.exec(id)
  if (!parts) return null
  const [year, month, day, hour] = parts.slice(1).map(Number)
  const startsAt = Date.UTC(year, month - 1, day, hour)
  // Rebuilding the address rejects dates such as February 30.
  return hour % OFFICIAL_EVERY_HOURS === 0 && officialId(startsAt) === id &&
    startsAt <= now + 30 * 24 * 60 * MINUTE ? startsAt : null
}

export function officialStarts(now: number, count: number) {
  const step = OFFICIAL_EVERY_HOURS * 60 * MINUTE
  const first = Math.floor(now / step) * step
  return Array.from({ length: count }, (_, index) => first + index * step)
}
