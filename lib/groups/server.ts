import type { Prisma } from '@prisma/client'
import { isObjectionable } from '@/lib/chatFilter'
import { prisma } from '@/lib/db'
import { finishSession } from '@/lib/finishSession'
import { compareDays, summarizeGroups } from './history'
import { getEffectiveMinutes, getSessionAttributionDate } from '@/lib/sessionStats'
import { SessionStatus } from '@/types'
import {
  LIMITS, OFFICIAL_PLAN, checkInRound, joinRound, officialId, officialStart, officialStarts, opensAt, sessionEnd, standing, validPlan,
} from './schedule'
import { leaveGroup, lockUser, planOf, progressOf } from './settle'
import type { GroupAction, GroupError, GroupHistory, GroupSession, NewGroup } from './types'
import { personalStatuses } from '@/lib/timeEntries'

type Tx = Prisma.TransactionClient

export class GroupProblem extends Error {
  constructor(readonly code: GroupError) { super(code) }
}

const MAX_MEMBERS = 100
const MAX_HOSTED = 5
/** How long a finished session stays available to its members, so that they see the result. */
const RESULT_MS = 60 * 60 * 1000

const details = {
  room: { select: { id: true, name: true, ownerId: true } },
  members: {
    orderBy: { joinedAt: 'asc' },
    include: { user: { select: { id: true, username: true, displayName: true, avatarUrl: true, isAnonymous: true } } },
  },
} satisfies Prisma.GroupSessionInclude
type Detailed = Prisma.GroupSessionGetPayload<{ include: typeof details }>

const canUseRoom = (userId: string | null): Prisma.RoomWhereInput => ({
  OR: [{ privacy: 'PUBLIC' }, ...(userId ? [{ ownerId: userId }, { members: { some: { userId } } }] : [])],
})
const visible = (userId: string | null): Prisma.GroupSessionWhereInput => ({ OR: [{ roomId: null }, { room: canUseRoom(userId) }] })

function present(session: Detailed, userId: string | null): GroupSession {
  return {
    id: session.id, title: session.title, official: session.id.startsWith('pomo-'),
    room: session.room && { id: session.room.id, name: session.room.name },
    plan: planOf(session), goalMinutes: session.goalMinutes,
    canCancel: userId !== null && (session.hostId === userId || session.room?.ownerId === userId) && +session.startsAt > Date.now(),
    members: session.members.map(member => ({
      ...progressOf(member), key: member.id, task: member.task,
      // A guest's ID also signs that guest in, so it never leaves the server.
      userId: member.user.isAnonymous ? null : member.user.id,
      username: member.user.username, displayName: member.user.displayName, avatarUrl: member.user.avatarUrl,
      me: member.userId === userId, host: member.userId === session.hostId,
    })),
  }
}

const officialRow = (startsAt: number) => ({
  id: officialId(startsAt), ...OFFICIAL_PLAN,
  startsAt: new Date(startsAt), endsAt: new Date(sessionEnd({ startsAt, ...OFFICIAL_PLAN })),
})

let planned = 0
/** Creates the next official sessions once per slot, so that no scheduled job is needed. */
async function planOfficial(now: number) {
  const starts = officialStarts(now, 5)
  const last = starts[starts.length - 1]
  if (planned === last) return
  await prisma.groupSession.createMany({ data: starts.map(officialRow), skipDuplicates: true })
  planned = last
}

export async function listGroups(userId: string | null, roomId: string | null) {
  const now = Date.now()
  await planOfficial(now)
  const mine = userId ? { members: { some: { userId } } } : null
  const sessions = await prisma.groupSession.findMany({
    where: {
      AND: [visible(userId), roomId ? { roomId } : {
        OR: [
          { roomId: null },
          ...(userId ? [{ room: { OR: [{ ownerId: userId }, { members: { some: { userId } } }] } }] : []),
          ...(mine ? [mine] : []),
        ],
      }],
      OR: [{ endsAt: { gt: new Date(now) } }, ...(mine ? [{ endsAt: { gt: new Date(now - RESULT_MS) }, ...mine }] : [])],
    },
    include: details, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }], take: 30,
  })
  return sessions.map(session => present(session, userId))
}

export async function getGroup(id: string, userId: string | null) {
  const now = Date.now()
  const start = officialStart(id, now)
  // An ad may lead here before anyone has opened the list for that day.
  if (start !== null && start > now) await prisma.groupSession.createMany({ data: [officialRow(start)], skipDuplicates: true })
  const session = await prisma.groupSession.findFirst({ where: { id, ...visible(userId) }, include: details })
  return session && present(session, userId)
}

/** Everything a person has focused in groups, for their own eyes. */
export async function groupHistory(userId: string, timezone: string): Promise<GroupHistory> {
  const now = Date.now()
  const [sessions, blocks] = await Promise.all([
    prisma.groupSession.findMany({
      where: { startsAt: { lte: new Date(now) }, members: { some: { userId, round: { gt: 0 } } } },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true, title: true, startsAt: true, minutes: true, rounds: true, rest: true,
        members: { where: { round: { gt: 0 } }, select: {
          userId: true, firstRound: true, round: true, enteredAt: true, leftAt: true,
          user: { select: { id: true, username: true, displayName: true, avatarUrl: true, isAnonymous: true } },
        } },
      },
    }),
    prisma.userBlock.findMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] }, select: { blockerId: true, blockedId: true } }),
  ])
  const hidden = new Set(blocks.flatMap(block => [block.blockerId, block.blockedId]))
  const summary = summarizeGroups(sessions.map(session => ({
    id: session.id, title: session.title, plan: planOf(session),
    mine: progressOf(session.members.find(member => member.userId === userId)!),
    others: session.members.filter(member => member.userId !== userId && !hidden.has(member.userId)).map(member => {
      const { isAnonymous, ...person } = member.user
      return { ...progressOf(member), person: { ...person, guest: isAnonymous } }
    }),
  })), now)

  const dates = new Intl.DateTimeFormat('en', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const dayOf = (date: Date) => {
    const parts = dates.formatToParts(date)
    return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)!.value).join('-')
  }
  const groupDays = new Set(sessions.map(session => dayOf(session.startsAt)))
  const daily = new Map<string, number>()
  if (groupDays.size) {
    const focus = await prisma.pomodoroSession.findMany({
      // A day of margin, because the first day begins at midnight in the person's own zone.
      where: { userId, status: { in: personalStatuses }, type: { in: ['WORK', 'TIME_TRACKING'] },
        startedAt: { gte: new Date(+sessions[0].startsAt - 24 * 60 * 60 * 1000) } },
      select: { type: true, status: true, duration: true, originalStartedAt: true, startedAt: true, endedAt: true, completedAt: true, pausedAt: true, remainingSeconds: true },
    })
    for (const session of focus) {
      const day = dayOf(getSessionAttributionDate(session))
      daily.set(day, (daily.get(day) ?? 0) + Math.max(0, getEffectiveMinutes(session) || 0))
    }
    // Today is not over, so it would pull its side down.
    daily.delete(dayOf(new Date(now)))
  }
  return { ...summary, days: compareDays(daily, groupDays) }
}

/** The next session anyone can join, for links that never expire. */
export async function nextGroupId() {
  const now = Date.now()
  await planOfficial(now)
  const sessions = await prisma.groupSession.findMany({
    where: { roomId: null, endsAt: { gt: new Date(now) } }, orderBy: { startsAt: 'asc' }, take: 20,
  })
  return sessions.find(session => joinRound(planOf(session), now) === 1)?.id ?? null
}

function cleanText(value: unknown, max: number) {
  if (value == null) return null
  if (typeof value !== 'string') throw new GroupProblem('invalid')
  const text = value.replace(/\s+/g, ' ').trim()
  if (text.length > max) throw new GroupProblem('invalid')
  if (isObjectionable(text)) throw new GroupProblem('language')
  return text || null
}

/** One person can only be in one place: sessions they still take part in may not overlap. */
async function assertFree(tx: Tx, userId: string, startsAt: Date, endsAt: Date, now: number) {
  const others = await tx.groupMember.findMany({
    where: { userId, leftAt: null, session: { startsAt: { lt: endsAt }, endsAt: { gt: startsAt } } }, include: { session: true },
  })
  if (others.some(other => ['waiting', 'in'].includes(standing(planOf(other.session), progressOf(other), now)))) throw new GroupProblem('busy')
}

/** The group timer replaces a personal one. Its time is kept, exactly as if it had been stopped by hand. */
async function stopPersonalTimers(tx: Tx, userId: string, now: number) {
  const timers = await tx.pomodoroSession.findMany({ where: { userId, status: { in: ['ACTIVE', 'PAUSED'] } } })
  for (const timer of timers) {
    const elapsed = Math.floor((now - +timer.startedAt) / 1000)
    const remainingSeconds = Math.max(0, timer.status === 'PAUSED'
      ? timer.remainingSeconds ?? timer.duration * 60 : timer.duration * 60 - elapsed)
    const data = { status: 'CANCELLED', endedAt: new Date(now), pausedAt: null, remainingSeconds }
    if (timer.type === 'TIME_TRACKING') await finishSession(tx, timer, SessionStatus.CANCELLED, data, data.endedAt)
    else await tx.pomodoroSession.update({ where: { id: timer.id }, data })
  }
}

async function checkIn(tx: Tx, sessionId: string, userId: string, now: number) {
  const member = await tx.groupMember.findUnique({ where: { sessionId_userId: { sessionId, userId } }, include: { session: true } })
  if (!member) throw new GroupProblem('closed')
  const plan = planOf(member.session)
  const progress = progressOf(member)
  const round = checkInRound(plan, progress, now)
  if (round === null) {
    // A second tab or a repeated click confirms what is already confirmed.
    if (['in', 'finished'].includes(standing(plan, progress, now))) return
    throw new GroupProblem('closed')
  }
  if (await tx.focusSession.findFirst({
    where: { status: 'active', OR: [{ senderId: userId, senderDone: false }, { recipientId: userId, recipientDone: false }] }, select: { id: true },
  })) throw new GroupProblem('busy')
  await stopPersonalTimers(tx, userId, now)
  await tx.groupMember.update({ where: { id: member.id }, data: { round: plan.rounds, enteredAt: new Date(now) } })
}

async function join(tx: Tx, sessionId: string, userId: string, task: string | null, now: number) {
  const session = await tx.groupSession.findUniqueOrThrow({
    where: { id: sessionId }, include: { _count: { select: { members: true } } },
  })
  const plan = planOf(session)
  const round = joinRound(plan, now)
  const existing = await tx.groupMember.findUnique({ where: { sessionId_userId: { sessionId, userId } } })
  // Whoever left or never came stays out, otherwise staying would mean nothing.
  if (round === null || (existing && !['waiting', 'in'].includes(standing(plan, progressOf(existing), now)))) throw new GroupProblem('closed')
  if (existing) return
  if (session._count.members >= MAX_MEMBERS) throw new GroupProblem('full')
  await assertFree(tx, userId, session.startsAt, session.endsAt, now)
  await tx.groupMember.create({ data: { sessionId, userId, task, firstRound: round, credited: round - 1 } })
  if (now >= opensAt(plan, round)) await checkIn(tx, sessionId, userId, now)
}

export async function actOnGroup(id: string, userId: string, body: GroupAction) {
  if (!await getGroup(id, userId)) throw new GroupProblem('missing')
  await prisma.$transaction(async tx => {
    await lockUser(tx, userId)
    const now = Date.now()
    if (body?.action === 'join') return join(tx, id, userId, cleanText(body.task, 100), now)
    if (body?.action === 'check-in') return checkIn(tx, id, userId, now)
    if (body?.action === 'cancel') {
      const { count } = await tx.groupSession.deleteMany({
        where: { id, startsAt: { gt: new Date(now) }, OR: [{ hostId: userId }, { room: { ownerId: userId } }] },
      })
      if (!count) throw new GroupProblem('closed')
      return
    }
    const member = await tx.groupMember.findUnique({ where: { sessionId_userId: { sessionId: id, userId } }, include: { session: true } })
    if (!member || !['waiting', 'in'].includes(standing(planOf(member.session), progressOf(member), now))) throw new GroupProblem('closed')
    if (body?.action === 'task') {
      await tx.groupMember.update({ where: { id: member.id }, data: { task: cleanText(body.task, 100) } })
    } else if (body?.action === 'leave') {
      // Nobody is let down before the session has begun, so that can still be undone.
      if (!member.round || now < +member.session.startsAt) await tx.groupMember.delete({ where: { id: member.id } })
      else await leaveGroup(tx, member, now)
    } else throw new GroupProblem('invalid')
  }, { timeout: 30000 })
  return getGroup(id, userId)
}

export async function createGroup(userId: string, body: NewGroup) {
  if (!body || typeof body !== 'object') throw new GroupProblem('invalid')
  const now = Date.now()
  const { minutes, rounds, rest, startsAt } = body
  const goalMinutes = body.goalMinutes ?? null
  const roomId = body.roomId ?? null
  if (!validPlan({ minutes, rounds, rest }) || !Number.isInteger(startsAt) || startsAt < now || startsAt > now + LIMITS.ahead ||
      (goalMinutes !== null && (!Number.isInteger(goalMinutes) || goalMinutes < minutes || goalMinutes > 60_000)) ||
      (roomId !== null && typeof roomId !== 'string')) throw new GroupProblem('invalid')
  const title = cleanText(body.title, 60)
  const task = cleanText(body.task, 100)
  if (roomId && !await prisma.room.findFirst({
    where: { id: roomId, OR: [{ ownerId: userId }, { members: { some: { userId } } }] }, select: { id: true },
  })) throw new GroupProblem('missing')
  const plan = { startsAt, minutes, rounds, rest }
  const id = await prisma.$transaction(async tx => {
    await lockUser(tx, userId)
    if (await tx.groupSession.count({ where: { hostId: userId, endsAt: { gt: new Date(now) } } }) >= MAX_HOSTED) throw new GroupProblem('limit')
    const [start, end] = [new Date(startsAt), new Date(sessionEnd(plan))]
    await assertFree(tx, userId, start, end, now)
    const session = await tx.groupSession.create({
      data: { hostId: userId, roomId, title, startsAt: start, endsAt: end, minutes, rounds, rest, goalMinutes },
    })
    await join(tx, session.id, userId, task, now)
    return session.id
  }, { timeout: 30000 })
  return getGroup(id, userId)
}
