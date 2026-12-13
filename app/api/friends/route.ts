import { NextRequest, NextResponse } from 'next/server'
import { getTokenFromHeader, verifyToken } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { act } from '@/lib/friends/actions'
import { Conflict, settleDue } from '@/lib/friends/sessions'
import { findPeople, snapshot } from '@/lib/friends/state'

export const dynamic = 'force-dynamic'

async function friends(request: NextRequest) {
  try {
    const token = getTokenFromHeader(request.headers.get('authorization'))
    const userId = token && verifyToken(token)?.userId
    if (!userId || !await prisma.user.findFirst({ where: { id: userId, isAnonymous: false }, select: { id: true } })) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const params = request.nextUrl.searchParams
    const headers = { 'Cache-Control': 'private, no-store' }
    if (request.method === 'POST') {
      const body = await request.json()
      await settleDue(userId)
      await act(userId, body)
    } else if (params.has('q')) {
      return NextResponse.json(await findPeople(userId, params.get('q')!.trim()), { headers })
    } else if (params.has('video')) {
      const pair = await prisma.focusSession.findFirst({
        where: {
          id: params.get('video')!, status: 'active', phaseEnd: { gt: new Date() },
          senderDone: false, recipientDone: false, OR: [{ senderId: userId }, { recipientId: userId }],
        },
        select: { senderId: true, recipientId: true },
      })
      if (!pair) return NextResponse.json({ error: 'Unavailable' }, { status: 403 })
      return NextResponse.json({ userId, partner: userId === pair.senderId ? pair.recipientId : pair.senderId }, { headers })
    }
    return NextResponse.json(await snapshot(userId, params.has('full')), { headers })
  } catch (error) {
    if (error instanceof Conflict || error instanceof SyntaxError) {
      return NextResponse.json({ error: 'STALE' }, { status: 409 })
    }
    console.error('Focus Friends request failed', error)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}

export { friends as GET, friends as POST }
