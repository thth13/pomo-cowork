import { NextRequest, NextResponse } from 'next/server'
import { getTokenFromHeader, verifyToken } from '@/lib/auth'
import { blockUser, listBlocked } from '@/lib/blocks'
import { prisma } from '@/lib/db'

export const dynamic = 'force-dynamic'

// GET lists the people this account blocked; POST and DELETE change one and return the new list.
async function blocks(request: NextRequest) {
  try {
    const token = getTokenFromHeader(request.headers.get('authorization'))
    const viewer = token && verifyToken(token)?.userId
    if (!viewer || !await prisma.user.findFirst({ where: { id: viewer, isAnonymous: false }, select: { id: true } })) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (request.method !== 'GET') {
      const blockedId = request.nextUrl.searchParams.get('userId')
      if (!blockedId || blockedId.length > 150 || blockedId === viewer) {
        return NextResponse.json({ error: 'Invalid user' }, { status: 400 })
      }
      if (request.method === 'DELETE') {
        await prisma.userBlock.deleteMany({ where: { blockerId: viewer, blockedId } })
      } else if (!await blockUser(viewer, blockedId)) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 })
      }
    }
    return NextResponse.json({ people: await listBlocked(viewer) }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('Block request failed', error)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}

export { blocks as GET, blocks as POST, blocks as DELETE }
