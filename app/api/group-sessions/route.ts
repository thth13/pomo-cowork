import { NextRequest } from 'next/server'
import { getTokenFromHeader, verifyToken } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { groupUser, respond } from '@/lib/groups/request'
import { createGroup, GroupProblem, listGroups } from '@/lib/groups/server'
import { settleGroups } from '@/lib/groups/settle'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  return respond(async () => {
    const userId = await groupUser(request)
    if (userId) await settleGroups(userId)
    return { sessions: await listGroups(userId, request.nextUrl.searchParams.get('room')) }
  })
}

// Everyone sees public sessions, so planning one takes an account.
export async function POST(request: NextRequest) {
  return respond(async () => {
    const token = getTokenFromHeader(request.headers.get('authorization'))
    const userId = token && verifyToken(token)?.userId
    if (!userId || !await prisma.user.findFirst({ where: { id: userId, isAnonymous: false }, select: { id: true } })) throw new GroupProblem('signin')
    return { session: await createGroup(userId, await request.json()) }
  })
}
