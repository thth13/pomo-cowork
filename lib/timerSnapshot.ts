import type { Prisma } from '@prisma/client'
import type { NextRequest } from 'next/server'
import { getTokenFromHeader, verifyToken } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { hasActiveProAccess } from '@/lib/pro'

export const noCache = { 'Cache-Control': 'no-store' }

type Account = Prisma.UserGetPayload<{ include: { settings: true } }>

export async function timerAccount(request: NextRequest): Promise<Account | null> {
  const token = getTokenFromHeader(request.headers.get('authorization'))
  const payload = token ? verifyToken(token, { allowGuest: true }) : null
  if (!payload) return null
  return prisma.user.findUnique({ where: { id: payload.userId }, include: { settings: true } })
}

/** The account's timer as clients outside the website read it. */
export async function timerSnapshot(user: Account, relatedSessionId?: string | null) {
  const [session, lastSession, relatedSession] = await Promise.all([
    prisma.pomodoroSession.findFirst({
      where: { userId: user.id, status: { in: ['ACTIVE', 'PAUSED'] } },
      orderBy: { createdAt: 'desc' },
      include: { room: { select: { id: true, name: true, backgroundGradientKey: true } } },
    }),
    prisma.pomodoroSession.findFirst({ where: { userId: user.id, status: { in: ['COMPLETED', 'CANCELLED'] } }, orderBy: { endedAt: 'desc' } }),
    relatedSessionId && relatedSessionId.length <= 200
      ? prisma.pomodoroSession.findFirst({ where: { id: relatedSessionId, userId: user.id } })
      : Promise.resolve(null),
  ])
  return {
    serverNow: Date.now(), session, lastSession,
    ...(relatedSessionId ? { relatedSession } : {}),
    user: { id: user.id, username: user.username, canTimeTrack: hasActiveProAccess(user), settings: user.settings },
  }
}
