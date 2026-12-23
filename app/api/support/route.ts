import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getTokenFromHeader, verifyToken } from '@/lib/auth'
import { supportReplySelect } from '@/lib/supportThreads'

export const dynamic = 'force-dynamic'

interface SupportPayload {
  name?: string
  email?: string
  subject?: string
  message: string
}

const isValidEmail = (value: string): boolean => {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

const HISTORY_LIMIT = 100
const noStore = { 'Cache-Control': 'private, no-store' }

const getUserId = (request: NextRequest): string | null => {
  const token = getTokenFromHeader(request.headers.get('authorization'))
  return (token && verifyToken(token)?.userId) || null
}

// The signed-in user's own messages and the team's replies, oldest first.
export async function GET(request: NextRequest) {
  try {
    const userId = getUserId(request)
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const messages = await prisma.supportMessage.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: HISTORY_LIMIT,
      select: {
        id: true,
        message: true,
        createdAt: true,
        replies: { select: supportReplySelect },
      },
    })

    const entries = messages
      .flatMap(({ replies, ...message }) => [
        { ...message, from: 'user' as const },
        ...replies.map(({ readAt, fromTeam, ...reply }) => ({ ...reply, from: fromTeam ? 'team' as const : 'user' as const })),
      ])
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    const unread = messages.reduce((sum, { replies }) => sum + replies.filter((reply) => reply.fromTeam && !reply.readAt).length, 0)

    return NextResponse.json({ entries, unread }, { headers: noStore })
  } catch (error) {
    console.error('Support chat error:', error)
    return NextResponse.json({ error: 'Failed to load messages' }, { status: 500 })
  }
}

// Marks replies as read up to the newest one the user has actually been shown.
export async function PATCH(request: NextRequest) {
  try {
    const userId = getUserId(request)
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const body = (await request.json().catch(() => null)) as { readThrough?: unknown } | null
    const readThrough = typeof body?.readThrough === 'string' ? new Date(body.readThrough) : null
    if (!readThrough || Number.isNaN(readThrough.getTime())) {
      return NextResponse.json({ error: 'A valid date is required' }, { status: 400 })
    }

    await prisma.supportReply.updateMany({
      where: { fromTeam: true, readAt: null, createdAt: { lte: readThrough }, supportMessage: { userId } },
      data: { readAt: new Date() },
    })
    return new NextResponse(null, { status: 204, headers: noStore })
  } catch (error) {
    console.error('Support read state error:', error)
    return NextResponse.json({ error: 'Failed to update messages' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as SupportPayload

    const name = body.name?.trim() || undefined
    const email = body.email?.trim()
    const subject = body.subject?.trim() || undefined
    const message = body.message?.trim()

    if (email && !isValidEmail(email)) {
      return NextResponse.json({ error: 'Valid email is required' }, { status: 400 })
    }

    if (!message || message.length === 0) {
      return NextResponse.json({ error: 'Message is required' }, { status: 400 })
    }

    if (name && name.length > 120) {
      return NextResponse.json({ error: 'Name is too long' }, { status: 400 })
    }

    if (subject && subject.length > 200) {
      return NextResponse.json({ error: 'Subject is too long' }, { status: 400 })
    }

    if (message.length > 4000) {
      return NextResponse.json({ error: 'Message is too long' }, { status: 400 })
    }

    const supportMessage = await prisma.supportMessage.create({
      data: {
        userId: getUserId(request),
        name,
        email: email ?? '',
        subject,
        message,
      },
    })

    return NextResponse.json({ id: supportMessage.id, createdAt: supportMessage.createdAt }, { status: 201 })
  } catch (error) {
    console.error('Support message error:', error)
    return NextResponse.json({ error: 'Failed to send message' }, { status: 500 })
  }
}
