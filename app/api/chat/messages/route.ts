import { Prisma } from '@prisma/client'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { verifyToken, getTokenFromHeader } from '@/lib/auth'
import { blockedIds } from '@/lib/blocks'
import { isObjectionable } from '@/lib/chatFilter'
import { CHAT_MINUTE_LIMIT, CHAT_WINDOW_MS, getChatRestriction, normalizeChatText } from '@/lib/chatPosting'
import type { ChatMessage as PublicChatMessage } from '@/types'

export const dynamic = 'force-dynamic'

const MAX_LEN = 1000
const PAGE_SIZE = 20

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const messageId = searchParams.get('messageId')
  const cursor = searchParams.get('cursor')
  const cursorTimestamp = searchParams.get('cursorTimestamp')
  const cursorDate = cursor && cursorTimestamp ? new Date(Number(cursorTimestamp)) : null
  if (cursorDate && Number.isNaN(cursorDate.getTime())) {
    return NextResponse.json({ error: 'Invalid cursor timestamp' }, { status: 400 })
  }
  const take = Number(searchParams.get('take') || PAGE_SIZE)
  const roomIdParam = searchParams.get('roomId')
  const mode = searchParams.get('mode')

  const normalizedRoomId = (() => {
    if (typeof roomIdParam !== 'string') return null
    const trimmed = roomIdParam.trim()
    return trimmed ? trimmed : null
  })()

  if (normalizedRoomId) {
    const room = await prisma.room.findUnique({
      where: { id: normalizedRoomId },
      select: { id: true, privacy: true, ownerId: true },
    })

    if (!room) {
      return NextResponse.json({ error: 'Invalid room' }, { status: 400 })
    }

    if (room.privacy === 'PRIVATE') {
      const authHeader = request.headers.get('authorization')
      const token = getTokenFromHeader(authHeader)
      const payload = token ? verifyToken(token) : null

      const member = payload && payload.userId !== room.ownerId
        ? await prisma.roomMember.findUnique({ where: { roomId_userId: { roomId: normalizedRoomId, userId: payload.userId } }, select: { id: true } })
        : null
      if (!payload || (payload.userId !== room.ownerId && !member)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }
    }
  }

  const viewerToken = getTokenFromHeader(request.headers.get('authorization'))
  const viewer = viewerToken ? verifyToken(viewerToken) : null
  const blocked = viewer ? await blockedIds(viewer.userId) : []

  // Для загрузки старых сообщений (при прокрутке вверх)
  const messages = await prisma.chatMessage.findMany({
    where: {
      ...(messageId ? { id: messageId } : {}),
      roomId: normalizedRoomId,
      ...(mode === 'messages' ? { type: 'message' } : mode === 'activities' ? { type: 'system', actionType: { in: ['work_start', 'time_tracking_start'] } } : {}),
      // Guests have no user ID, and NOT IN alone would drop them.
      ...(blocked.length ? { AND: { OR: [{ userId: null }, { userId: { notIn: blocked } }] } } : {}),
      // A timestamp and ID remain a usable cursor after the message is removed.
      ...(cursor && cursorDate ? { OR: [
        { createdAt: { lt: cursorDate } },
        { createdAt: cursorDate, id: { lt: cursor } },
      ] } : {}),
    },
    take: take + 1, // Берем на 1 больше чтобы узнать есть ли еще сообщения
    ...(cursor && !cursorDate ? {
      skip: 1, 
      cursor: { id: cursor } 
    } : {}),
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: {
      id: true,
      userId: true,
      username: true,
      roomId: true,
      text: true,
      type: true,
      actionType: true,
      actionDuration: true,
      actionTask: true,
      createdAt: true,
      replyTo: { select: { id: true, userId: true, username: true, text: true } },
      user: {
        select: {
          avatarUrl: true
        }
      }
    }
  })

  const hasMore = messages.length > take
  const resultMessages = hasMore ? messages.slice(0, take) : messages

  const items: PublicChatMessage[] = resultMessages.reverse().map((m) => ({
    id: m.id,
    userId: m.userId,
    username: m.username,
    avatarUrl: m.user?.avatarUrl || undefined,
    roomId: m.roomId ?? null,
    text: m.text,
    replyTo: m.replyTo && !blocked.includes(m.replyTo.userId ?? '')
      ? { id: m.replyTo.id, username: m.replyTo.username, text: m.replyTo.text } : null,
    timestamp: new Date(m.createdAt).getTime(),
    type: m.type === 'system' ? 'system' : 'message',
    ...(m.type === 'system' && m.actionType && {
      action: {
        type: m.actionType as any,
        ...(m.actionDuration && { duration: m.actionDuration }),
        ...(m.actionTask ? { task: m.actionTask } : {})
      }
    })
  }))

  return NextResponse.json({
    items,
    hasMore,
    // Курсор - это самое старое сообщение из загруженных (первое в массиве items)
    nextCursor: hasMore && items.length > 0 ? items[0].id : null
  })
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as { 
    userId?: string | null; 
    username?: string; 
    text?: string;
    replyToId?: string;
    roomId?: string | null;
    type?: 'message' | 'system';
    action?: {
      type: 'work_start' | 'break_start' | 'long_break_start' | 'timer_stop' | 'session_complete' | 'time_tracking_start';
      duration?: number;
      task?: string;
    }
  } | null
  if (!body) return NextResponse.json({ error: 'invalid_json' }, { status: 400 })

  const isSystem = body.type === 'system'
  if (isSystem && !body.action) {
    return NextResponse.json({ error: 'Invalid system action' }, { status: 400 })
  }
  let username = (body.username ?? 'Guest').toString().slice(0, 100)
  let userId = body.userId ?? null

  // Timer activity remains available to guests; authored messages require registration.
  if (!isSystem) {
    const token = getTokenFromHeader(request.headers.get('authorization'))
    const payload = token ? verifyToken(token) : null
    if (!payload) return NextResponse.json({ error: 'Registration required' }, { status: 401 })

    const author = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, username: true, isAnonymous: true },
    })
    if (!author || author.isAnonymous) {
      return NextResponse.json({ error: 'Registration required' }, { status: 403 })
    }
    userId = author.id
    username = author.username
  }
  const normalizedRoomId = (() => {
    if (typeof body.roomId !== 'string') return null
    const trimmed = body.roomId.trim()
    return trimmed ? trimmed : null
  })()
  const actionTaskInput = body.action?.task ? body.action.task.toString().slice(0, 120) : null

  if (normalizedRoomId) {
    const room = await prisma.room.findUnique({
      where: { id: normalizedRoomId },
      select: { id: true, privacy: true, ownerId: true },
    })

    if (!room) {
      return NextResponse.json({ error: 'Invalid room' }, { status: 400 })
    }

    if (room.privacy === 'PRIVATE') {
      const authHeader = request.headers.get('authorization')
      const token = getTokenFromHeader(authHeader)
      const payload = token ? verifyToken(token) : null

      const allowedByOwnerToken = Boolean(payload && payload.userId === room.ownerId)
      const allowedSystemOwnerId = Boolean(isSystem && userId && userId === room.ownerId)

      const member = payload && !allowedByOwnerToken
        ? await prisma.roomMember.findUnique({ where: { roomId_userId: { roomId: normalizedRoomId, userId: payload.userId } }, select: { id: true } })
        : null
      if (!allowedByOwnerToken && !allowedSystemOwnerId && !member) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }
    }
  }

  const replyToId = body.replyToId
  if (replyToId != null) {
    if (isSystem || typeof replyToId !== 'string' || !replyToId) {
      return NextResponse.json({ error: 'Invalid reply' }, { status: 400 })
    }
    const parent = await prisma.chatMessage.findFirst({
      where: { id: replyToId, roomId: normalizedRoomId, type: 'message' },
      select: { userId: true },
    })
    if (!parent || parent.userId === userId) {
      return NextResponse.json({ error: 'Reply target unavailable' }, { status: 409 })
    }
  }

  let text: string
  let actionType: string | null = null
  let actionDuration: number | null = null
  let actionTask: string | null = null

  if (isSystem && body.action) {
    // Для системных сообщений генерируем текст на основе действия
    switch (body.action.type) {
      case 'work_start':
        actionTask = actionTaskInput
        text = actionTask
          ? `${username} начал работу "${actionTask}"${body.action.duration ? ` на ${body.action.duration} минут` : ''}`
          : `${username} начал работу${body.action.duration ? ` на ${body.action.duration} минут` : ''}`
        actionDuration = body.action.duration || null
        break
      case 'break_start':
        text = `${username} начал перерыв`
        break
      case 'long_break_start':
        text = `${username} начал долгий перерыв`
        break
      case 'session_complete':
        actionTask = actionTaskInput
        text = actionTask
          ? `${username} завершил сессию "${actionTask}"`
          : `${username} завершил сессию`
        break
      case 'time_tracking_start':
        actionTask = actionTaskInput
        text = actionTask
          ? `${username} запустил тайм-трек сессию "${actionTask}"`
          : `${username} запустил тайм-трек сессию`
        break
      case 'timer_stop':
        text = `${username} остановил таймер`
        break
      default:
        text = `${username} выполнил действие`
    }
    actionType = body.action.type
    if (!actionTask) {
      actionTask = actionTaskInput
    }
  } else {
    text = (body.text ?? '').toString().slice(0, MAX_LEN).trim()
    if (!normalizeChatText(text)) return NextResponse.json({ error: 'empty' }, { status: 400 })
    if (isObjectionable(text)) {
      return NextResponse.json({ error: 'This message contains language that isn’t allowed here.' }, { status: 422 })
    }
  }

  const createMessage = (db: Prisma.TransactionClient, createdAt?: Date) => db.chatMessage.create({
    data: { 
      text, 
      username, 
      userId,
      ...(normalizedRoomId ? { roomId: normalizedRoomId } : {}),
      type: isSystem ? 'system' : 'message',
      actionType,
      actionDuration,
      replyToId,
      actionTask,
      createdAt,
    },
    select: {
      id: true,
      userId: true,
      username: true,
      roomId: true,
      text: true,
      type: true,
      actionType: true,
      actionDuration: true,
      actionTask: true,
      createdAt: true,
      replyTo: { select: { id: true, username: true, text: true } },
      user: {
        select: {
          avatarUrl: true
        }
      }
    }
  })

  const saveAuthoredMessage = async (tx: Prisma.TransactionClient) => {
    if (!userId) return NextResponse.json({ error: 'Registration required' }, { status: 403 })
    // Take the author's lock before reading history, including sends from other rooms or tabs.
    const [clock] = await tx.$queryRaw<{ now: Date }[]>`
      SELECT clock_timestamp() AS now FROM pg_advisory_xact_lock(hashtext(${'chat-post:' + userId}))
    `
    const now = clock.now.getTime()
    const recent = await tx.chatMessage.findMany({
      where: { userId, type: 'message', createdAt: { gt: new Date(now - CHAT_WINDOW_MS) } },
      orderBy: { createdAt: 'desc' },
      select: { text: true, createdAt: true },
      take: CHAT_MINUTE_LIMIT,
    })
    const limit = getChatRestriction(recent, text, now)
    if (limit) {
      return NextResponse.json(limit, { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } })
    }
    return createMessage(tx, clock.now)
  }
  const saved = await (isSystem
    ? createMessage(prisma)
    : prisma.$transaction(saveAuthoredMessage, { isolationLevel: 'ReadCommitted' })
  ).catch((error: unknown) => {
    if (replyToId && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003'
      && String(error.meta?.field_name).includes('replyToId')) return null
    throw error
  })
  if (!saved) return NextResponse.json({ error: 'Reply target unavailable' }, { status: 409 })
  if (saved instanceof NextResponse) return saved

  const result: PublicChatMessage = {
    id: saved.id,
    userId: saved.userId,
    username: saved.username,
    avatarUrl: saved.user?.avatarUrl || undefined,
    roomId: saved.roomId ?? null,
    text: saved.text,
    replyTo: saved.replyTo,
    timestamp: new Date(saved.createdAt).getTime(),
    type: saved.type === 'system' ? 'system' : 'message',
    ...(saved.type === 'system' && saved.actionType && {
      action: {
        type: saved.actionType as any,
        ...(saved.actionDuration && { duration: saved.actionDuration }),
        ...(saved.actionTask ? { task: saved.actionTask } : {})
      }
    })
  }
  return NextResponse.json(result)
}
