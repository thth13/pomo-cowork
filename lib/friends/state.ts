import type { FocusSession } from '@prisma/client'
import { prisma } from '@/lib/db'
import { weekStart } from '@/lib/journal/stats'
import { getUtcDayStart } from '@/lib/ranks'
import { joinableTimer } from './actions'
import { between, Conflict, occupied, openRequests, waitingStatuses, participating, personalTimers, settleDue } from './sessions'
import type { Contact, FriendsState, ProfileFriendsPage, Round } from './types'

const profile = { id: true, username: true, displayName: true, avatarUrl: true } as const
const dayMs = 86400000

export async function profileFriends(userId: string, viewerId: string | undefined, offset: number): Promise<ProfileFriendsPage> {
  const where = {
    accepted: true,
    OR: [{ senderId: userId, recipient: { isAnonymous: false } }, { recipientId: userId, sender: { isAnonymous: false } }],
  }
  const [links, total, link] = await Promise.all([
    prisma.focusFriend.findMany({
      where, skip: offset, take: 24, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { sender: { select: profile }, recipient: { select: profile } },
    }),
    prisma.focusFriend.count({ where }),
    viewerId && viewerId !== userId ? prisma.focusFriend.findFirst({
      where: between(userId, viewerId), select: { accepted: true, senderId: true },
    }) : null,
  ])
  const next = offset + links.length
  return {
    friends: links.map(({ sender, recipient }) => sender.id === userId ? recipient : sender),
    total,
    relationship: !link ? 'none' : link.accepted ? 'friends' : link.senderId === viewerId ? 'outgoing' : 'incoming',
    nextOffset: links.length && next < total ? next : null,
  }
}

export async function findPeople(userId: string, term: string) {
  const contains = { contains: term.slice(0, 80), mode: 'insensitive' as const }
  return prisma.user.findMany({
    where: {
      isAnonymous: false, id: { not: userId },
      blocks: { none: { blockedId: userId } }, blockedBy: { none: { blockerId: userId } },
      ...(term ? { OR: [{ username: contains }, { displayName: contains }] } : {
        sentFriendRequests: { none: { recipientId: userId } },
        receivedFriendRequests: { none: { senderId: userId } },
      }),
    },
    select: profile, take: 25, orderBy: [{ lastSeenAt: { sort: 'desc', nulls: 'last' } }, { username: 'asc' }],
  })
}

function totals(days: { day: Date; seconds: number }[], now: Date) {
  const monday = weekStart(now)
  let cursor = +getUtcDayStart(now)
  let total = 0, week = 0, streak = 0
  for (const { day, seconds } of days) {
    total += seconds
    if (day >= monday) week += seconds
    if (!streak && +day === cursor - dayMs) cursor -= dayMs
    if (+day === cursor) {
      streak++
      cursor -= dayMs
    }
  }
  return { total: Math.round(total / 60), week: Math.round(week / 60), streak }
}

async function round(pair: FocusSession, sender: boolean): Promise<Round> {
  const friendId = sender ? pair.recipientId : pair.senderId
  const taskId = sender ? pair.recipientTask : pair.senderTask
  const alone = sender ? pair.recipientDone : pair.senderDone
  const task = !alone && taskId ? await prisma.task.findFirst({
    where: { id: taskId, userId: friendId }, select: { title: true },
  }) : null
  return {
    id: pair.id, friendId, joinId: pair.joinId, tracker: pair.phase === 'tracker', alone, complete: pair.status === 'complete',
    readyUntil: +pair.expiresAt,
    waiting: waitingStatuses.includes(pair.status),
    ready: pair.status === (sender ? 'sender_ready' : 'recipient_ready'),
    partnerReady: pair.status === (sender ? 'recipient_ready' : 'sender_ready'),
    phase: pair.phase === 'break' ? 'break' : 'focus', index: pair.phaseIndex,
    start: +pair.phaseStart, end: +pair.phaseEnd, focusedSeconds: pair.focusedSeconds,
    plan: { minutes: pair.minutes, breaks: pair.breaks, rest: pair.rest },
    taskId: sender ? pair.senderTask : pair.recipientTask, partnerTask: task?.title,
    heart: (sender ? pair.recipientHeart : pair.senderHeart)?.getTime() ?? 0,
  }
}

export async function snapshot(userId: string, full: boolean): Promise<FriendsState> {
  const where = {
    ...participating([userId]),
    AND: { OR: [
      { status: 'active' }, { status: { in: openRequests }, expiresAt: { gt: new Date() } },
      { status: 'complete', phaseEnd: { gt: new Date(Date.now() - 86400000) } },
    ] },
  }
  const latest = () => prisma.focusSession.findFirst({ where, orderBy: { createdAt: 'desc' } })
  let pair = await latest()
  if (pair?.joinId && openRequests.includes(pair.status)) {
    // Pausing, stopping or hiding a public timer voids a pending join request.
    try {
      const timer = await joinableTimer(prisma, pair.recipientId, pair.joinId)
      if (+timer.end !== +pair.phaseEnd) throw new Conflict()
    } catch (error) {
      if (!(error instanceof Conflict)) throw error
      await prisma.focusSession.deleteMany({ where: { id: pair.id, status: { in: openRequests } } })
      pair = await latest()
    }
  }
  if (pair?.status === 'active' && +pair.phaseEnd <= Date.now()) {
    await settleDue(userId)
    pair = await latest()
  }
  const now = new Date()
  const sender = pair?.senderId === userId
  const friendId = pair && (sender ? pair.recipientId : pair.senderId)
  const links = await prisma.focusFriend.findMany({
    where: {
      OR: [{ senderId: userId }, { recipientId: userId }],
      ...(!full ? { AND: { OR: [
        { recipientId: userId, accepted: false },
        ...(friendId ? [{ senderId: friendId }, { recipientId: friendId }] : []),
      ] } } : {}),
    },
    include: {
      sender: { select: profile }, recipient: { select: profile },
      days: { orderBy: { day: 'desc' } },
    },
    orderBy: { createdAt: 'desc' },
  })
  const ids = full ? links.filter(link => link.accepted).map(link => link.senderId === userId ? link.recipientId : link.senderId) : []
  const [timers, hidden, paired] = ids.length ? await Promise.all([
    prisma.pomodoroSession.findMany({
      where: personalTimers(ids),
      select: { id: true, userId: true, task: true, startedAt: true, duration: true, type: true, status: true, room: { select: { privacy: true } } },
    }),
    prisma.userSettings.findMany({ where: { userId: { in: ids }, offline: true }, select: { userId: true } }),
    prisma.focusSession.findMany({ where: { ...participating(ids), AND: occupied(now) }, select: { senderId: true, recipientId: true, senderDone: true, recipientDone: true } }),
  ]) : [[], [], []]
  const privateIds = new Set(hidden.map(item => item.userId))
  const busy = new Set<string>()
  for (const item of paired) {
    if (!item.senderDone) busy.add(item.senderId)
    if (!item.recipientDone) busy.add(item.recipientId)
  }
  const byUser = new Map(timers.map(timer => [timer.userId, timer] as const))
  const people = links.map<Contact>(link => {
    const sent = link.senderId === userId
    const other = sent ? link.recipient : link.sender
    const timer = byUser.get(other.id)
    const visible = !privateIds.has(other.id) && timer?.room?.privacy !== 'PRIVATE'
    const join = visible && !busy.has(other.id) && timer && timer.status === 'ACTIVE' && timer.type === 'WORK' && timer.duration <= 180 &&
      +timer.startedAt + timer.duration * 60000 > +now ? timer : null
    return {
      ...other, group: link.accepted ? 'friends' : sent ? 'find' : 'requests', sent: !link.accepted && sent,
      hidden: !visible,
      busy: visible && (busy.has(other.id) || (!!timer && !join)),
      sessionId: join?.id, task: join?.task, endsAt: join ? +join.startedAt + join.duration * 60000 : 0,
      ...totals(link.days, now),
    }
  })
  if (friendId && !people.some(item => item.id === friendId)) {
    const partner = await prisma.user.findUnique({ where: { id: friendId }, select: profile })
    if (partner) people.push({ ...partner, group: 'find', endsAt: 0, week: 0, total: 0, streak: 0 })
  }
  return {
    people,
    round: pair && pair.status !== 'pending' ? await round(pair, sender) : null,
    invitation: pair?.status === 'pending' && friendId ? {
      id: pair.id, incoming: !sender, friendId, joinId: pair.joinId, tracker: pair.phase === 'tracker',
      plan: { minutes: pair.minutes, breaks: pair.breaks, rest: pair.rest },
      end: +pair.phaseEnd, expires: +pair.expiresAt,
    } : null,
    serverNow: Date.now(),
  }
}
