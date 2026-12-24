import { Prisma } from '@prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import { getTokenFromHeader, verifyToken } from '@/lib/auth'
import { prisma } from '@/lib/db'

export const dynamic = 'force-dynamic'

const REASONS: Record<string, string> = {
  spam: 'Spam',
  harassment: 'Harassment or bullying',
  hate: 'Hate speech',
  sexual: 'Sexual content',
  other: 'Something else',
}
const HOURLY_LIMIT = 20

// Reports land in the admin support inbox, with a copy of the message in case it is removed later.
export async function POST(request: NextRequest) {
  try {
    const token = getTokenFromHeader(request.headers.get('authorization'))
    const payload = token ? verifyToken(token) : null
    const reporter = payload && await prisma.user.findFirst({ where: { id: payload.userId, isAnonymous: false }, select: { id: true } })
    if (!reporter) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const body = (await request.json().catch(() => null)) as { messageId?: unknown; userId?: unknown; reason?: unknown } | null
    const reason = typeof body?.reason === 'string' && Object.hasOwn(REASONS, body.reason) ? REASONS[body.reason] : null
    const messageId = typeof body?.messageId === 'string' ? body.messageId : null
    const userId = typeof body?.userId === 'string' ? body.userId : null
    if (!reason || (!messageId && !userId)) return NextResponse.json({ error: 'Invalid report' }, { status: 400 })

    let subject: string
    let details: string
    if (messageId) {
      const message = await prisma.chatMessage.findUnique({
        where: { id: messageId },
        select: { id: true, text: true, username: true, userId: true, roomId: true, room: { select: { privacy: true } } },
      })
      // Only the general chat and public rooms are readable by everyone.
      if (!message || message.room?.privacy === 'PRIVATE') return NextResponse.json({ error: 'Message not found' }, { status: 404 })
      subject = `Chat report: ${message.username}`
      details = `Message: ${message.text}\nMessage ID: ${message.id}\nAuthor ID: ${message.userId ?? 'guest'}`
    } else {
      const user = await prisma.user.findUnique({ where: { id: userId! }, select: { id: true, username: true, description: true } })
      if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 })
      subject = `Profile report: ${user.username}`
      details = `About: ${user.description || 'empty'}\nUser ID: ${user.id}`
    }

    const recent = await prisma.supportMessage.count({
      where: { userId: reporter.id, id: { startsWith: 'report:' }, createdAt: { gt: new Date(Date.now() - 3_600_000) } },
    })
    if (recent >= HOURLY_LIMIT) return NextResponse.json({ error: 'Too many reports', retryAfter: 3600 }, { status: 429 })

    try {
      await prisma.supportMessage.create({
        data: {
          // One report per person and target.
          id: `report:${reporter.id}:${messageId ?? userId}`,
          userId: reporter.id, email: '', subject: subject.slice(0, 200), message: `Reason: ${reason}\n${details}`.slice(0, 4000),
        },
      })
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error
    }
    return NextResponse.json({ success: true }, { status: 201 })
  } catch (error) {
    console.error('Report failed', error)
    return NextResponse.json({ error: 'Failed to send the report' }, { status: 500 })
  }
}
