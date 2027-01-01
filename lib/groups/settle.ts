import type { GroupMember, GroupSession, Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { finishSession } from '@/lib/finishSession'
import { flushTogglExports } from '@/lib/toggl'
import { SessionStatus } from '@/types'
import { focusInterval, roundEnd, standing, type GroupPlan, type Progress } from './schedule'

type Tx = Prisma.TransactionClient
type Membership = GroupMember & { session: GroupSession }

export const planOf = (session: Pick<GroupSession, 'startsAt' | 'minutes' | 'rounds' | 'rest'>): GroupPlan => ({
  startsAt: +session.startsAt, minutes: session.minutes, rounds: session.rounds, rest: session.rest,
})
export const progressOf = (member: Pick<GroupMember, 'firstRound' | 'round' | 'enteredAt' | 'leftAt'>): Progress => ({
  first: member.firstRound, round: member.round,
  entered: member.enteredAt && +member.enteredAt, left: member.leftAt && +member.leftAt,
})

/** The same lock as /api/sessions, so a timer and a group round are never saved twice. */
export async function lockUser(tx: Tx, userId: string) {
  await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(hashtext(${userId}))`
}

const uncredited = (userId: string) => ({ userId, credited: { lt: prisma.groupMember.fields.round } })

async function saveRound(tx: Tx, member: Membership, start: number, end: number, completed: boolean) {
  const seconds = Math.round((end - start) / 1000)
  if (seconds < 1) return
  const startedAt = new Date(start)
  const session = await tx.pomodoroSession.create({
    data: {
      userId: member.userId, roomId: member.session.roomId, type: 'WORK', status: 'PAIRED',
      task: member.task ?? 'Group focus session',
      duration: Math.max(1, completed ? Math.round(seconds / 60) : Math.ceil(seconds / 60)),
      startedAt, originalStartedAt: startedAt,
    },
  })
  // Like a stopped tracker, an unfinished round keeps its time without counting as a pomodoro.
  const status = completed ? SessionStatus.COMPLETED : SessionStatus.CANCELLED
  const endedAt = new Date(end)
  const result = await finishSession(tx, session, status, {
    status, endedAt,
    ...(completed ? {} : { type: 'TIME_TRACKING', remainingSeconds: Math.max(0, session.duration * 60 - seconds) }),
  }, endedAt)
  const rank = result?.progression.rankUp
  if (rank?.shouldNotify) await tx.notification.create({
    data: {
      userId: member.userId, type: 'RANK_UP', title: `New rank: ${rank.rankName}`,
      message: `Congratulations! You reached ${rank.rankName} with ${rank.experience.toLocaleString('en-US')} XP.`,
    },
  })
}

/** Saves every confirmed round that has ended. A member who has just left also gets the round in progress. */
async function creditRounds(tx: Tx, member: Membership, now: number) {
  const plan = planOf(member.session)
  const progress = progressOf(member)
  let credited = member.credited
  for (let round = credited + 1; round <= member.round; round++) {
    const over = roundEnd(plan, round)
    if (now < over && progress.left === null) break
    const { start, end } = focusInterval(plan, progress, round, now)
    await saveRound(tx, member, start, end, end === over)
    credited = round
  }
  if (credited !== member.credited) await tx.groupMember.update({ where: { id: member.id }, data: { credited } })
}

/** Rounds are saved on the member's next request, however long their page was closed. */
export async function settleGroups(userId: string) {
  const pending = await prisma.groupMember.findMany({ where: uncredited(userId), include: { session: true } })
  const now = Date.now()
  if (!pending.some(member => roundEnd(planOf(member.session), member.credited + 1) <= now)) return
  await prisma.$transaction(async tx => {
    await lockUser(tx, userId)
    const members = await tx.groupMember.findMany({
      where: uncredited(userId), include: { session: true }, orderBy: { session: { startsAt: 'asc' } },
    })
    for (const member of members) await creditRounds(tx, member, now)
  }, { timeout: 30000 })
  await flushTogglExports(userId).catch(() => console.error('Toggl export deferred until the next timer stop'))
}

export async function leaveGroup(tx: Tx, member: Membership, now: number) {
  const leftAt = new Date(now)
  await tx.groupMember.update({ where: { id: member.id }, data: { leftAt } })
  await creditRounds(tx, { ...member, leftAt }, now)
}

/** Sessions that have started with these people taking part. */
export async function runningGroups(tx: Tx, userIds: string[], now: number) {
  const date = new Date(now)
  const members = await tx.groupMember.findMany({
    where: { userId: { in: userIds }, leftAt: null, round: { gt: 0 }, session: { startsAt: { lte: date }, endsAt: { gt: date } } },
    include: { session: true },
  })
  return members.filter(member => standing(planOf(member.session), progressOf(member), now) === 'in')
}

/** Starting a timer of your own means abandoning the group. The caller holds the user's timer lock. */
export async function leaveRunningGroups(tx: Tx, userId: string) {
  const now = Date.now()
  for (const member of await runningGroups(tx, [userId], now)) await leaveGroup(tx, member, now)
}
