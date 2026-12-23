import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { authorizeAdmin } from '@/lib/adminRequest'
import { byLastActivity, supportReplySelect } from '@/lib/supportThreads'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const denied = await authorizeAdmin(request)
    if (denied) return denied

    const messages = await prisma.supportMessage.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        id: true,
        name: true,
        email: true,
        subject: true,
        message: true,
        status: true,
        createdAt: true,
        user: {
          select: { id: true, username: true, email: true, avatarUrl: true, isAnonymous: true },
        },
        replies: { orderBy: { createdAt: 'asc' }, select: supportReplySelect },
      },
    })

    return NextResponse.json(messages.sort(byLastActivity))
  } catch (error) {
    console.error('Support messages error:', error)
    return NextResponse.json({ error: 'Failed to load support messages' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const denied = await authorizeAdmin(request)
    if (denied) return denied

    const body = (await request.json().catch(() => null)) as { messageId?: unknown; message?: unknown } | null
    const messageId = typeof body?.messageId === 'string' ? body.messageId : ''
    const message = typeof body?.message === 'string' ? body.message.trim() : ''
    if (!messageId || !message) {
      return NextResponse.json({ error: 'Write a reply before sending.' }, { status: 400 })
    }
    if (message.length > 4000) {
      return NextResponse.json({ error: 'The reply is too long.' }, { status: 400 })
    }

    const supportMessage = await prisma.supportMessage.findUnique({
      where: { id: messageId },
      select: { user: { select: { isAnonymous: true } } },
    })
    if (!supportMessage) {
      return NextResponse.json({ error: 'This message is no longer available.' }, { status: 404 })
    }
    // Only registered accounts have the feedback chat, so nobody else could see a reply.
    if (!supportMessage.user || supportMessage.user.isAnonymous) {
      return NextResponse.json({ error: 'This sender has no registered account to receive replies.' }, { status: 409 })
    }

    const [reply] = await prisma.$transaction([
      prisma.supportReply.create({ data: { supportMessageId: messageId, message, fromTeam: true }, select: supportReplySelect }),
      prisma.supportMessage.update({ where: { id: messageId }, data: { status: 'ANSWERED' } }),
    ])
    return NextResponse.json(reply, { status: 201 })
  } catch (error) {
    console.error('Support reply error:', error)
    return NextResponse.json({ error: 'Failed to send the reply' }, { status: 500 })
  }
}
