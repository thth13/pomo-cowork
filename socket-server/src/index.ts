import dotenv from 'dotenv'
import { registerFocusVideo } from './focusVideo'
import { registerFocusPairs } from './focusPairs'
import { registerGroupSignals } from './groupSignals'
import { registerBodyDoubling } from './bodyDoubling'
import express from 'express'
import type { Server } from 'http'
import http from 'http'
import cors from 'cors'
import { Server as IOServer } from 'socket.io'
import axios from 'axios'

dotenv.config()

interface PomodoroSession {
  id: string
  userId: string
  username: string
  avatarUrl?: string
  experience?: number
  isPro?: boolean
  roomId?: string | null
  task: string
  type: string
  timeRemaining: number
  startedAt: string
  duration: number
  status?: 'PAUSED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED'
  socketId?: string
  // The device the timer was started on, shown next to the person.
  platform?: 'mobile'
  // A phone closes its socket when the app leaves the screen, while its timer goes on.
  background?: boolean
  leftAt?: number
  lastUpdate?: number
  startTime: number
  chatMessageId?: string
}

interface ChatMessage {
  id: string
  userId: string | null
  username: string
  avatarUrl?: string
  roomId?: string | null
  text: string
  timestamp: number
  type?: 'message' | 'system'
  action?: {
    type: 'work_start' | 'break_start' | 'long_break_start' | 'timer_stop' | 'session_complete' | 'time_tracking_start'
    duration?: number
    task?: string
  }
}

interface LastSeenResponse {
  success: boolean
  lastSeenAt?: string | null
}

const app = express()
const server: Server = http.createServer(app)

app.use(express.json())

const corsOrigin = process.env.CORS_ORIGIN?.split(',').map((origin) => origin.trim()) ?? '*' // eslint-disable-line @typescript-eslint/prefer-nullish-coalescing

const io = new IOServer(server, {
  path: '/socket',
  cors: {
    origin: corsOrigin,
    credentials: true
  }
})

registerBodyDoubling(io)

const sessions = new Map<string, PomodoroSession>()
// Activity survives disconnects without keeping the timer in the online list.
const sessionActivity = new Map<string, { session: PomodoroSession; touchedAt: number }>()
const startOperations = new Map<string, Promise<void>>()
const endOperations = new Map<string, Promise<void>>()
const ACTIVITY_RETENTION_MS = 7 * 24 * 60 * 60 * 1000
// How long an app in the background keeps a session without an end of its own in the list.
const BACKGROUND_PAUSED_MS = 60 * 60 * 1000
const BACKGROUND_TRACKING_MS = 12 * 60 * 60 * 1000
const onlineUsers = new Map<string, number>()
const socketUserMap = new Map<string, string>()
const userConnectionCounts = new Map<string, number>()
const anonymousSockets = new Map<string, string>()
const anonymousConnectionCounts = new Map<string, number>()
const userNames = new Map<string, string>()
const userAvatars = new Map<string, string>()
const chatMessagesByRoom = new Map<string, ChatMessage[]>()
const announcedChatMessages = new Map<string, number>()
const CHAT_ANNOUNCEMENT_TTL_MS = 60_000
const reactionsByTarget = new Map<string, Map<string, string>>()

const MAX_CHAT_HISTORY = 100
const normalizeRoomId = (roomId?: string | null) => {
  if (typeof roomId !== 'string') return null
  const trimmed = roomId.trim()
  return trimmed ? trimmed : null
}

const getRoomKey = (roomId?: string | null) => normalizeRoomId(roomId) ?? 'global'

const getChatHistoryForRoom = (roomId?: string | null) => {
  const key = getRoomKey(roomId)
  return chatMessagesByRoom.get(key) ?? []
}

const pushChatMessageForRoom = (message: ChatMessage) => {
  const key = getRoomKey(message.roomId ?? null)
  const arr = chatMessagesByRoom.get(key) ?? []
  arr.push(message)
  if (arr.length > MAX_CHAT_HISTORY) {
    arr.splice(0, arr.length - MAX_CHAT_HISTORY)
  }
  chatMessagesByRoom.set(key, arr)
}

const buildReactionCounts = (targetMap?: Map<string, string>) => {
  const counts: Record<string, number> = {}
  if (!targetMap) return counts
  targetMap.forEach((emoji) => {
    counts[emoji] = (counts[emoji] ?? 0) + 1
  })
  return counts
}

const serializeReactionCounts = () => {
  const result: Record<string, Record<string, number>> = {}
  reactionsByTarget.forEach((targetMap, targetUserId) => {
    const counts = buildReactionCounts(targetMap)
    if (Object.keys(counts).length > 0) {
      result[targetUserId] = counts
    }
  })
  return result
}

const getMyReactionsForUser = (userId: string) => {
  const result: Record<string, string> = {}
  reactionsByTarget.forEach((targetMap, targetUserId) => {
    const emoji = targetMap.get(userId)
    if (emoji) {
      result[targetUserId] = emoji
    }
  })
  return result
}

const clearReactionsTargetingUser = (userId: string, ioServer: IOServer) => {
  const targetMap = reactionsByTarget.get(userId)
  if (targetMap) {
    targetMap.forEach((emoji, fromUserId) => {
      targetMap.delete(fromUserId)
      ioServer.emit('reaction-update', {
        action: 'remove',
        toUserId: userId,
        fromUserId,
        emoji,
        previousEmoji: emoji,
        counts: buildReactionCounts(targetMap)
      })
    })
    reactionsByTarget.delete(userId)
  }
}

// URL to Next.js API
const API_URL = process.env.API_URL || 'http://localhost:3000'
registerFocusVideo(io, API_URL)
const refreshFocusPairs = registerFocusPairs(io, API_URL)
registerGroupSignals(io)

// Function to save system messages to database via API
const saveSystemMessageToDB = async (message: ChatMessage) => {
  try {
    const apiUrl = process.env.API_URL || 'http://localhost:3000'
    const response = await axios.post(`${apiUrl}/api/chat/messages`, {
      userId: message.userId,
      username: message.username,
      roomId: message.roomId ?? null,
      type: 'system',
      action: message.action
    }, { timeout: 10000 })
    return response.data as { id: string } | null
  } catch (error) {
    console.error('Failed to save system message to database:', error)
    return null
  }
}

const deleteSystemMessageFromDB = async (messageId: string, sessionId?: string) => {
  if (!messageId) return
  try {
    const apiUrl = process.env.API_URL || 'http://localhost:3000'
    const url = new URL(`/api/chat/messages/${messageId}`, apiUrl)
    if (sessionId) {
      url.searchParams.set('sessionId', sessionId)
    }
    await axios.delete(url.toString(), { timeout: 10000 })
  } catch (error) {
    console.error(`Failed to delete system message ${messageId} from database:`, error)
  }
}

const updateLastSeenAt = async (userId: string) => {
  try {
    const apiUrl = process.env.API_URL || 'http://localhost:3000'
    await axios.post<LastSeenResponse>(`${apiUrl}/api/users/${userId}/last-seen`, {
      lastSeenAt: new Date().toISOString()
    })
  } catch (error) {
    console.error('Failed to update lastSeenAt:', error)
  }
}

const incrementUserConnection = (userId: string) => {
  const next = (userConnectionCounts.get(userId) ?? 0) + 1
  userConnectionCounts.set(userId, next)

  if (next === 1) {
    onlineUsers.set(userId, Date.now())
    io.emit('user-online', { userId, online: true })
  }
}

const decrementUserConnection = (userId: string) => {
  const current = userConnectionCounts.get(userId)
  if (!current) {
    return
  }

  const next = current - 1
  if (next <= 0) {
    userConnectionCounts.delete(userId)
    onlineUsers.delete(userId)
    io.emit('user-online', { userId, online: false })
    void updateLastSeenAt(userId)
  } else {
    userConnectionCounts.set(userId, next)
  }
}

const addAnonymousConnection = (anonymousId: string, socketId: string) => {
  const prev = anonymousSockets.get(socketId)
  if (prev === anonymousId) {
    // Idempotent: same mapping already set for this socket
    return
  }

  if (prev && prev !== anonymousId) {
    // Decrement previous mapping
    const prevCount = anonymousConnectionCounts.get(prev) ?? 0
    if (prevCount <= 1) {
      anonymousConnectionCounts.delete(prev)
      void updateLastSeenAt(prev)
    } else {
      anonymousConnectionCounts.set(prev, prevCount - 1)
    }
  }

  const next = (anonymousConnectionCounts.get(anonymousId) ?? 0) + 1
  anonymousConnectionCounts.set(anonymousId, next)
  anonymousSockets.set(socketId, anonymousId)
  if (next === 1) void updateLastSeenAt(anonymousId)
}

const removeAnonymousConnectionBySocket = (socketId: string) => {
  const anonymousId = anonymousSockets.get(socketId)
  if (!anonymousId) {
    return
  }

  anonymousSockets.delete(socketId)

  const current = anonymousConnectionCounts.get(anonymousId)
  if (!current) {
    return
  }

  const next = current - 1
  if (next <= 0) {
    anonymousConnectionCounts.delete(anonymousId)
    void updateLastSeenAt(anonymousId)
  } else {
    anonymousConnectionCounts.set(anonymousId, next)
  }
}

const serializeSessions = () =>
  Array.from(sessions.values()).map((session) => ({
    id: session.id,
    userId: session.userId,
    username: session.username,
    avatarUrl: session.avatarUrl,
    experience: session.experience ?? 0,
    isPro: session.isPro ?? false,
    roomId: session.roomId ?? null,
    task: session.task,
    type: session.type,
    duration: session.duration,
    timeRemaining: session.timeRemaining,
    startedAt: session.startedAt,
    status: session.status,
    platform: session.platform
  }))

const hasLeft = (session: PomodoroSession) => {
  if (!session.leftAt) return false
  const away = Date.now() - session.leftAt
  if (session.status === 'PAUSED') return away > BACKGROUND_PAUSED_MS
  if (session.type === 'TIME_TRACKING') return away > BACKGROUND_TRACKING_MS
  return Date.now() > session.startTime + session.duration * 60_000
}

// Periodic cleanup of outdated sessions (every minute)
setInterval(() => {
  const now = Date.now()
  for (const [id, expiresAt] of announcedChatMessages) {
    if (expiresAt <= now) announcedChatMessages.delete(id)
  }
  for (const [id, activity] of sessionActivity) {
    if (!sessions.has(id) && Date.now() - activity.touchedAt > ACTIVITY_RETENTION_MS) {
      sessionActivity.delete(id)
      startOperations.delete(id)
      endOperations.delete(id)
    }
  }
  let cleaned = 0
  sessions.forEach((session, sessionId) => {
    const elapsed = (Date.now() - session.startTime) / 1000
    if ((session.status !== 'PAUSED' && elapsed > session.duration * 60 + 300) || hasLeft(session)) {
      sessions.delete(sessionId)
      cleaned += 1
    }
  })

  if (cleaned > 0) {
    io.emit('session-update', serializeSessions())
  }
}, 60000)

// Periodic cleanup of "ghost" connections
setInterval(() => {
  // Check if there are active sockets for each user
  const activeSockets = new Set<string>()
  io.sockets.sockets.forEach(socket => {
    const userId = socketUserMap.get(socket.id)
    if (userId) {
      activeSockets.add(userId)
    }
  })

  // Remove users without active sockets
  let cleaned = false
  onlineUsers.forEach((_, userId) => {
    if (!activeSockets.has(userId)) {
      onlineUsers.delete(userId)
      userConnectionCounts.delete(userId)
      void updateLastSeenAt(userId)
      cleaned = true
    }
  })

  // Clean anonymous connections
  const activeAnonymousSockets = new Set<string>()
  io.sockets.sockets.forEach(socket => {
    const anonId = anonymousSockets.get(socket.id)
    if (anonId) {
      activeAnonymousSockets.add(anonId)
    }
  })

  anonymousConnectionCounts.forEach((_, anonId) => {
    if (!activeAnonymousSockets.has(anonId)) {
      anonymousConnectionCounts.delete(anonId)
      void updateLastSeenAt(anonId)
      cleaned = true
    }
  })

  if (cleaned) {
    emitPresenceSnapshot()
  }
}, 30000) // Every 30 seconds

const presenceSnapshot = () => ({
  userIds: Array.from(onlineUsers.keys()),
  anonymousIds: Array.from(anonymousConnectionCounts.keys()),
  userCount: onlineUsers.size,
  anonymousCount: anonymousConnectionCounts.size,
  total: onlineUsers.size + anonymousConnectionCounts.size,
})

const emitPresenceSnapshot = () => {
  io.emit('online-users', presenceSnapshot())
}

interface ChatAuthor {
  id: string
  username: string
  avatarUrl?: string | null
  isAnonymous: boolean
}

io.on('connection', (socket) => {
  // Share short-lived verification between typing events and message sends.
  let chatAuth: { token: string; expiresAt: number; author: Promise<ChatAuthor | null> } | null = null
  const getChatAuthor = async (token?: string): Promise<ChatAuthor | null> => {
    if (typeof token !== 'string' || !token) return null
    if (!chatAuth || chatAuth.token !== token || chatAuth.expiresAt <= Date.now()) {
      const author = axios.get<ChatAuthor>(`${API_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 5000,
      }).then(({ data }) => data.id && !data.isAnonymous ? data : null).catch(() => null)
      chatAuth = { token, expiresAt: Date.now() + 30_000, author }
    }
    const author = await chatAuth.author
    if (!socket.connected || !author || socketUserMap.get(socket.id) !== author.id || anonymousSockets.has(socket.id)) return null
    return author
  }
  emitPresenceSnapshot()
  
  // Online sessions are owned exclusively by connected clients.
  socket.emit('session-update', serializeSessions())

  socket.on('join-presence', (payload?: { userId: string | null; anonymousId?: string | null; username?: string | null; avatarUrl?: string | null }) => {
    const userId = payload?.userId ?? null
    const anonymousId = payload?.anonymousId ?? null
    const username = payload?.username ?? null
    const avatarUrl = payload?.avatarUrl ?? null

    const previousUserId = socketUserMap.get(socket.id)
    const previousAnonymousId = anonymousSockets.get(socket.id)
    if (previousUserId && previousUserId !== userId) {
      socket.leave(`user-${previousUserId}`)
      socketUserMap.delete(socket.id)
      decrementUserConnection(previousUserId)
    }
    if ((previousUserId && previousUserId !== userId) ||
        (previousAnonymousId && previousAnonymousId !== anonymousId)) {
      sessions.forEach((session, sessionId) => {
        if (session.socketId === socket.id) sessions.delete(sessionId)
      })
      io.emit('session-update', serializeSessions())
    }

    if (userId) {
      socket.join(`user-${userId}`)
      socketUserMap.set(socket.id, userId)
      if (username) {
        userNames.set(userId, username)
      }
      if (avatarUrl) {
        userAvatars.set(userId, avatarUrl)
      } else {
        userAvatars.delete(userId)
      }
      if (previousUserId !== userId) incrementUserConnection(userId)
    }

    if (anonymousId) {
      addAnonymousConnection(anonymousId, socket.id)
    } else {
      removeAnonymousConnectionBySocket(socket.id)
    }

    emitPresenceSnapshot()
  })

  // Clients rarely poll for friends, so signals sent close together wait for each other instead of being dropped.
  const friendTargets = new Set<string>()
  let friendToken: string | undefined
  let friendTimer: NodeJS.Timeout | undefined
  let lastFriendUpdate = 0
  const announceFriends = async () => {
    friendTimer = undefined
    lastFriendUpdate = Date.now()
    const rooms = Array.from(friendTargets, id => `user-${id}`)
    friendTargets.clear()
    const author = await getChatAuthor(friendToken)
    if (!author) return
    socket.to([...rooms, `user-${author.id}`]).emit('friends-changed')
    refreshFocusPairs()
  }
  socket.on('friends-changed', (payload?: { token?: string; friendId?: string }) => {
    const target = payload?.friendId
    if (typeof target !== 'string' || !target || target.length > 150 || friendTargets.size >= 20) return
    friendTargets.add(target)
    friendToken = payload?.token
    friendTimer ??= setTimeout(() => void announceFriends(), Math.max(0, lastFriendUpdate + 300 - Date.now()))
  })

  let chatLookupTimes: number[] = []
  socket.on('chat-send', async (payload?: { savedMessageId?: string; token?: string; roomId?: string | null }) => {
    const id = payload?.savedMessageId
    if (typeof id !== 'string' || !id || id.length > 100 || announcedChatMessages.has(id)) return
    const now = Date.now()
    chatLookupTimes = chatLookupTimes.filter(time => time > now - 10_000)
    if (chatLookupTimes.length >= 10) return
    chatLookupTimes.push(now)

    const author = await getChatAuthor(payload?.token)
    if (!author) return
    const roomId = normalizeRoomId(payload?.roomId)
    const response = await axios.get<{ items: ChatMessage[] }>(`${API_URL}/api/chat/messages`, {
      params: { messageId: id, mode: 'messages', roomId },
      headers: { Authorization: `Bearer ${payload?.token}` },
      timeout: 5000,
    }).catch(() => null)
    const message = response?.data?.items?.[0]
    if (!message || message.id !== id || message.type !== 'message' || message.userId !== author.id
      || (message.roomId ?? null) !== roomId || !socket.connected || announcedChatMessages.has(id)) return
    const expiresAt = message.timestamp + CHAT_ANNOUNCEMENT_TTL_MS
    if (expiresAt <= Date.now()) return
    announcedChatMessages.set(id, expiresAt)
    if (!roomId) pushChatMessageForRoom(message)
    // Receivers load the text through the same room access check as history.
    socket.broadcast.emit('chat-new', { savedMessageId: id, id, userId: author.id, roomId, type: 'message' })
  })

  let nextHistoryRequest = 0
  socket.on('chat-history', async (payload?: { roomId?: string | null; token?: string }) => {
    const now = Date.now()
    if (now < nextHistoryRequest) return
    nextHistoryRequest = now + 500
    const roomId = normalizeRoomId(payload?.roomId ?? null)
    if (!roomId) {
      socket.emit('chat-history', getChatHistoryForRoom(null))
      return
    }
    const response = await axios.get<{ items: ChatMessage[] }>(`${API_URL}/api/chat/messages`, {
      params: { roomId, take: MAX_CHAT_HISTORY },
      headers: payload?.token ? { Authorization: `Bearer ${payload.token}` } : {},
      timeout: 5000,
    }).catch(() => null)
    socket.emit('chat-history', response?.data.items ?? [])
  })

  let nextTypingEvent = 0
  socket.on('chat-typing', async (payload: { isTyping: boolean; token?: string; roomId?: string | null }) => {
    const now = Date.now()
    if (now < nextTypingEvent) return
    nextTypingEvent = now + 500
    const author = await getChatAuthor(payload?.token)
    if (!author) return
    const username = author.username
    const roomId = normalizeRoomId(payload?.roomId ?? null)
    socket.broadcast.emit('chat-typing', {
      username,
      isTyping: Boolean(payload?.isTyping),
      roomId
    })
  })

  const registerSessionEvent = <T,>(
    event: string,
    operations: Map<string, Promise<void>>,
    identify: (payload: T) => { id: string; userId?: string },
    handle: (payload: T) => Promise<void>,
  ) => {
    socket.on(event, (payload: T, acknowledge?: (accepted: boolean) => void) => {
      const { id, userId } = identify(payload)
      const ownerId = socketUserMap.get(socket.id) ?? anonymousSockets.get(socket.id)
      const existingOwner = sessionActivity.get(id)?.session.userId ?? sessions.get(id)?.userId
      if (!id || !ownerId || userId !== ownerId || (existingOwner && existingOwner !== ownerId)) {
        if (typeof acknowledge === 'function') acknowledge(false)
        return
      }
      let operation = operations.get(id)
      if (!operation) {
        // Install before executing so simultaneous retries share the same work.
        operation = Promise.resolve().then(() => handle(payload))
        operations.set(id, operation)
      }
      operation.then(() => {
        if (typeof acknowledge === 'function') acknowledge(true)
      }).catch((error) => {
        operations.delete(id)
        console.error(`Failed ${event} for ${id}:`, error)
        if (typeof acknowledge === 'function') acknowledge(false)
      })
    })
  }

  registerSessionEvent('session-start', startOperations,
    (data: PomodoroSession & { activityOnly?: boolean }) => ({ id: data.id, userId: data.userId }),
    async (sessionData) => {
    // Remove any existing sessions for this user/socket to prevent duplicates
    const userId = sessionData.userId || (socketUserMap.get(socket.id) ?? null)
    const anonymousId = anonymousSockets.get(socket.id)

    if (!sessionData.activityOnly) {
      if (userId) {
        clearReactionsTargetingUser(userId, io)
      }

      // Clean up any existing sessions for this user
      sessions.forEach((existingSession, existingSessionId) => {
        const isSameUser = (
          (userId && existingSession.userId === userId) ||
          (anonymousId && existingSession.socketId === socket.id)
        )

        if (isSameUser && existingSessionId !== sessionData.id) {
          console.log(`Removing duplicate session ${existingSessionId} for user ${userId || anonymousId}`)
          sessions.delete(existingSessionId)
        }
      })
    }

    const startTime = new Date(sessionData.startedAt).getTime() || Date.now()
    const sessionRecord: PomodoroSession = {
      ...sessionData,
      platform: sessionData.platform === 'mobile' ? 'mobile' : undefined,
      background: undefined,
      leftAt: undefined,
      status: sessionData.status ?? 'ACTIVE',
      timeRemaining: sessionData.timeRemaining ?? sessionData.duration * 60,
      socketId: socket.id,
      startTime,
    }

    // Send system message about session start - use data from sessionData
    let username = sessionData.username || 'Guest'
    let avatarUrl = sessionData.avatarUrl

    // Fallback to maps if sessionData doesn't have the info
    if (!username || username === 'Guest') {
      if (userId) {
        username = userNames.get(userId) ?? `User-${userId.slice(0, 6)}`
        avatarUrl = userAvatars.get(userId)
      } else if (anonymousId) {
        username = `Guest-${anonymousId.slice(-4)}`
      }
    }

    sessionRecord.username = username
    sessionRecord.avatarUrl = avatarUrl

    let actionType: 'work_start' | 'break_start' | 'long_break_start' | 'time_tracking_start'
    switch (sessionData.type) {
      case 'WORK':
        actionType = 'work_start'
        break
      case 'SHORT_BREAK':
        actionType = 'break_start'
        break
      case 'LONG_BREAK':
        actionType = 'long_break_start'
        break
      case 'TIME_TRACKING':
        actionType = 'time_tracking_start'
        break
      default:
        actionType = 'work_start'
    }

    const systemMessage: ChatMessage = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      userId,
      username,
      avatarUrl,
      roomId: sessionRecord.roomId ?? null,
      text: '',
      timestamp: Date.now(),
      type: 'system',
      action: {
        type: actionType,
        ...(actionType === 'work_start' && { 
          duration: sessionData.duration,
          task: sessionData.task 
        }),
        ...(actionType === 'time_tracking_start' && {
          task: sessionData.task
        })
      }
    }

    // Store locally and broadcast
    const tempId = systemMessage.id
    pushChatMessageForRoom(systemMessage)

    // Publish immediately; chat persistence must not delay or resurrect a session.
    sessionActivity.set(sessionData.id, { session: sessionRecord, touchedAt: Date.now() })
    // Retried/offline starts create activity only; the current snapshot owns presence.
    if (!sessionData.activityOnly && !endOperations.has(sessionData.id)) {
      sessions.set(sessionData.id, sessionRecord)
      io.emit('session-update', serializeSessions())
    }

    // Save to database
    const savedMessage = await saveSystemMessageToDB(systemMessage)
    if (savedMessage?.id) {
      systemMessage.id = savedMessage.id
    }
    sessionRecord.chatMessageId = systemMessage.id
    const onlineSession = sessions.get(sessionData.id)
    if (onlineSession) onlineSession.chatMessageId = systemMessage.id

    // Replace message in per-room history with persisted ID if needed
    if (systemMessage.id !== tempId) {
      const key = getRoomKey(systemMessage.roomId ?? null)
      const history = chatMessagesByRoom.get(key)
      if (history) {
        const idx = history.findIndex((m) => m.id === tempId)
        if (idx !== -1) {
          history[idx] = systemMessage
          chatMessagesByRoom.set(key, history)
        }
      }
    }

    io.emit('chat-new', systemMessage)

    io.emit('session-update', serializeSessions())
  })

  socket.on('session-sync', async (payload: PomodoroSession & { token?: string }) => {
    // Keep credentials out of stored sessions and broadcasts.
    const { token, ...sessionData } = payload
    const ownerId = socketUserMap.get(socket.id) ?? anonymousSockets.get(socket.id)
    const existingOwner = sessionActivity.get(sessionData.id)?.session.userId ?? sessions.get(sessionData.id)?.userId
    if (!ownerId || sessionData.userId !== ownerId || endOperations.has(sessionData.id)) return
    if (existingOwner && existingOwner !== ownerId) {
      if (!existingOwner.startsWith('anon_') || !token) return
      const author = await getChatAuthor(token)
      if (!author || author.id !== ownerId) return
      // Registration changes the database owner. Verify it before transferring cache ownership.
      const ownedSessions = await axios.get<Array<{ id: string; userId: string }>>(`${API_URL}/api/sessions?activeOnly=1`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 5000,
      }).then(({ data }) => data).catch(() => [])
      if (!socket.connected || socketUserMap.get(socket.id) !== ownerId ||
          !ownedSessions.some(session => session.id === sessionData.id && session.userId === ownerId) ||
          endOperations.has(sessionData.id)) return
      const activity = sessionActivity.get(sessionData.id)
      if (activity) {
        activity.session = { ...activity.session, userId: ownerId, username: author.username, avatarUrl: author.avatarUrl ?? undefined }
      }
      for (const history of chatMessagesByRoom.values()) {
        for (const message of history) {
          if (message.userId !== existingOwner) continue
          message.userId = ownerId
          message.username = author.username
          message.avatarUrl = author.avatarUrl ?? undefined
        }
      }
    }
    // Remove any existing sessions for this user/socket to prevent duplicates
    const userId = sessionData.userId || (socketUserMap.get(socket.id) ?? null)
    const anonymousId = anonymousSockets.get(socket.id)
    
    // Clean up any existing sessions for this user (but don't remove the one we're syncing)
    sessions.forEach((existingSession, existingSessionId) => {
      const isSameUser = (
        (userId && existingSession.userId === userId) ||
        (anonymousId && existingSession.socketId === socket.id)
      )
      
      if (isSameUser && existingSessionId !== sessionData.id) {
        console.log(`Removing duplicate session ${existingSessionId} during sync for user ${userId || anonymousId}`)
        sessions.delete(existingSessionId)
      }
    })

    const existingSession = sessions.get(sessionData.id)

    // Sync existing session without sending system message
    const effectiveTimeRemaining = typeof sessionData.timeRemaining === 'number'
      ? sessionData.timeRemaining
      : existingSession?.timeRemaining ?? sessionData.duration * 60

    const syncStartTime = Date.now() - (sessionData.duration * 60 * 1000 - effectiveTimeRemaining * 1000)

    sessions.set(sessionData.id, {
      ...sessionData,
      platform: existingSession ? existingSession.platform : sessionData.platform === 'mobile' ? 'mobile' : undefined,
      // Only the app itself says that it is back; an open tab of the website does not.
      background: sessionData.background === false ? false : existingSession?.background,
      leftAt: undefined,
      status: sessionData.status ?? existingSession?.status ?? 'ACTIVE',
      timeRemaining: effectiveTimeRemaining,
      socketId: socket.id,
      startTime: syncStartTime,
      chatMessageId: sessionActivity.get(sessionData.id)?.session.chatMessageId ?? existingSession?.chatMessageId,
      username: sessionData.username || userNames.get(userId ?? '') || 'Guest',
      avatarUrl: sessionData.avatarUrl,
      lastUpdate: Date.now(),
    })

    io.emit('session-update', serializeSessions())
  })

  // The app is about to disconnect because it left the screen. Its session stays in the list.
  socket.on('session-background', (sessionId: string, acknowledge?: (accepted: boolean) => void) => {
    const session = sessions.get(sessionId)
    const ownerId = socketUserMap.get(socket.id) ?? anonymousSockets.get(socket.id)
    const accepted = Boolean(session && ownerId && session.userId === ownerId)
    if (session && accepted) session.background = true
    if (typeof acknowledge === 'function') acknowledge(accepted)
  })

  socket.on('session-pause', (sessionId: string) => {
    const session = sessions.get(sessionId)
    if (!session) {
      return
    }

    session.status = 'PAUSED'
    io.emit('session-update', serializeSessions())
  })

  registerSessionEvent('session-end', endOperations,
    (payload: { sessionId: string; reason?: 'manual' | 'completed' | 'reset'; removeActivity?: boolean; session?: Omit<PomodoroSession, 'startTime'> }) => ({
      id: payload.sessionId,
      userId: payload.session?.userId ?? sessionActivity.get(payload.sessionId)?.session.userId ?? sessions.get(payload.sessionId)?.userId,
    }),
    async (payload) => {
    const sessionId = payload?.sessionId
    const reason = payload?.reason ?? 'manual'
    const onlineSession = sessions.get(sessionId)
    // Presence ends immediately, even while the start message is being saved.
    sessions.delete(sessionId)
    io.emit('session-update', serializeSessions())
    // Start persistence may still be in flight when Stop or reconnect arrives.
    await startOperations.get(sessionId)
    const activity = sessionActivity.get(sessionId)
    const snapshot = onlineSession ?? payload.session ?? activity?.session
    const session: PomodoroSession | undefined = snapshot ? {
      ...snapshot,
      chatMessageId: activity?.session.chatMessageId ?? onlineSession?.chatMessageId,
      startTime: onlineSession?.startTime ?? new Date(snapshot.startedAt).getTime(),
    } : undefined
    if (!session) return
    sessionActivity.set(sessionId, { session, touchedAt: Date.now() })

    if (session.userId && !Array.from(sessions.values()).some((active) => active.userId === session.userId)) {
      clearReactionsTargetingUser(session.userId, io)
    }

    const shouldRemoveActivity = reason === 'manual' && (
      payload?.removeActivity ||
      (Date.now() - session.startTime < 60 * 1000)
    )

    // Send system message only when session is completed (timer finished)
    if (reason === 'completed' && session.type === 'WORK') {
      const userId = session.userId || (socketUserMap.get(socket.id) ?? null)
      const anonymousId = anonymousSockets.get(socket.id)
      let username = session.username || 'Guest'
      let avatarUrl = session.avatarUrl

      // Fallback to maps if session doesn't have the info
      if (!username || username === 'Guest') {
        if (userId) {
          username = userNames.get(userId) ?? `User-${userId.slice(0, 6)}`
          avatarUrl = userAvatars.get(userId)
        } else if (anonymousId) {
          username = `Guest-${anonymousId.slice(-4)}`
        }
      }

      const systemMessage: ChatMessage = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        userId,
        username,
        avatarUrl,
        roomId: session.roomId ?? null,
        text: '',
        timestamp: Date.now(),
        type: 'system',
        action: {
          type: 'session_complete',
          task: session.task,
          duration: session.duration
        }
      }

      // Store locally and broadcast
      pushChatMessageForRoom(systemMessage)
      
      // Save to database (best-effort)
      const tempId = systemMessage.id
      const saved = await saveSystemMessageToDB(systemMessage)
      if (saved?.id) {
        systemMessage.id = saved.id

        // Replace message in per-room history with persisted ID if needed
        const key = getRoomKey(systemMessage.roomId ?? null)
        const history = chatMessagesByRoom.get(key)
        if (history) {
          const idx = history.findIndex((m) => m.id === tempId)
          if (idx !== -1) {
            history[idx] = systemMessage
            chatMessagesByRoom.set(key, history)
          }
        }
      }
      
      io.emit('chat-new', systemMessage)
    }

    if (shouldRemoveActivity && session.chatMessageId) {
      const key = getRoomKey(session.roomId ?? null)
      const history = chatMessagesByRoom.get(key)
      if (history) {
        const index = history.findIndex((message) => message.id === session.chatMessageId)
        if (index !== -1) {
          history.splice(index, 1)
          chatMessagesByRoom.set(key, history)
        }
      }
      io.emit('chat-remove', session.chatMessageId)
      await deleteSystemMessageFromDB(session.chatMessageId, session.id)
    }

  })

  socket.on('timer-tick', (payload?: { sessionId: string; timeRemaining: number }) => {
    if (!payload?.sessionId) return
    const session = sessions.get(payload.sessionId)
    if (!session) {
      return
    }

    // Update time and bind to current socket (if user returned)
    session.timeRemaining = Number(payload.timeRemaining) || 0
    session.lastUpdate = Date.now()
    session.startTime = Date.now() - (session.duration * 60 - session.timeRemaining) * 1000
    session.socketId = socket.id

    if (payload.timeRemaining % 30 === 0) {
      io.emit('session-update', serializeSessions())
    }
  })

  socket.on('get-active-sessions', () => {
    socket.emit('session-update', serializeSessions())
  })

  socket.on('get-online-users', () => {
    socket.emit('online-users', presenceSnapshot())
  })

  socket.on('get-reactions', (payload?: { userId?: string | null }) => {
    const userId = typeof payload?.userId === 'string' ? payload.userId : null
    socket.emit('reaction-snapshot', {
      countsByTarget: serializeReactionCounts(),
      myReactionsByTarget: userId ? getMyReactionsForUser(userId) : {}
    })
  })

  socket.on('reaction-set', (payload: { fromUserId: string; toUserId: string; emoji: string }) => {
    if (!payload?.fromUserId || !payload?.toUserId || !payload?.emoji) return
    const targetMap = reactionsByTarget.get(payload.toUserId) ?? new Map<string, string>()
    const previousEmoji = targetMap.get(payload.fromUserId) ?? null
    targetMap.set(payload.fromUserId, payload.emoji)
    reactionsByTarget.set(payload.toUserId, targetMap)

    io.emit('reaction-update', {
      action: 'set',
      toUserId: payload.toUserId,
      fromUserId: payload.fromUserId,
      emoji: payload.emoji,
      previousEmoji,
      counts: buildReactionCounts(targetMap)
    })
  })

  socket.on('reaction-remove', (payload: { fromUserId: string; toUserId: string }) => {
    if (!payload?.fromUserId || !payload?.toUserId) return
    const targetMap = reactionsByTarget.get(payload.toUserId)
    if (!targetMap) return
    const previousEmoji = targetMap.get(payload.fromUserId) ?? null
    if (!previousEmoji) return
    targetMap.delete(payload.fromUserId)
    if (targetMap.size === 0) {
      reactionsByTarget.delete(payload.toUserId)
    } else {
      reactionsByTarget.set(payload.toUserId, targetMap)
    }

    io.emit('reaction-update', {
      action: 'remove',
      toUserId: payload.toUserId,
      fromUserId: payload.fromUserId,
      emoji: previousEmoji,
      previousEmoji,
      counts: buildReactionCounts(targetMap)
    })
  })

  socket.on('tomato-throw', (payload: { fromUserId: string; toUserId: string; fromUsername: string; x?: number; y?: number }) => {
    // Broadcast tomato throw to all clients
    io.emit('tomato-receive', {
      id: `tomato-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      fromUserId: payload.fromUserId,
      toUserId: payload.toUserId,
      fromUsername: payload.fromUsername,
      timestamp: Date.now(),
      x: payload.x,
      y: payload.y
    })
  })

  socket.on('disconnect', () => {
    const userId = socketUserMap.get(socket.id)
    if (userId) {
      socketUserMap.delete(socket.id)
      decrementUserConnection(userId)
    }

    // A disconnected timer is no longer an online session. The client restores
    // its current snapshot on reconnect, including paused sessions.
    const disconnectedSessionIds: string[] = []
    sessions.forEach((session, sessionId) => {
      if (session.socketId === socket.id) {
        const activity = sessionActivity.get(sessionId)
        if (activity) activity.touchedAt = Date.now()
        disconnectedSessionIds.push(sessionId)
        if (session.background) {
          session.socketId = undefined
          session.leftAt = Date.now()
        } else {
          sessions.delete(sessionId)
        }
      }
    })
    if (disconnectedSessionIds.length > 0) {
      io.emit('session-update', serializeSessions())
      // Another connected tab may still be running the same timer.
      for (const sessionId of disconnectedSessionIds) {
        socket.broadcast.emit('session-sync-request', sessionId)
      }
    }

    removeAnonymousConnectionBySocket(socket.id)

    emitPresenceSnapshot()
  })
})

app.use(cors({ origin: corsOrigin, credentials: true }))

app.post('/chat/remove', (req, res) => {
  const ids: unknown = req.body?.ids
  if (!Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ error: 'ids_required' })
  }

  const uniqueIds = Array.from(new Set(ids.filter((id): id is string => typeof id === 'string')))
  const removedIds: string[] = []

  uniqueIds.forEach((id) => {
    // Remove from any room history that contains the message
    for (const [key, history] of chatMessagesByRoom.entries()) {
      const index = history.findIndex((message) => message.id === id)
      if (index !== -1) {
        history.splice(index, 1)
        chatMessagesByRoom.set(key, history)
        break
      }
    }
    removedIds.push(id)
    io.emit('chat-remove', id)
  })

  res.json({ removed: removedIds })
})

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' })
})

app.post('/admin/reset-presence', (_req, res) => {
  // Сброс всех данных о присутствии
  onlineUsers.clear()
  userConnectionCounts.clear()
  socketUserMap.clear()
  anonymousSockets.clear()
  anonymousConnectionCounts.clear()
  userNames.clear()
  
  emitPresenceSnapshot()
  
  res.json({ 
    status: 'reset', 
    message: 'All presence data has been reset',
    timestamp: Date.now()
  })
})

app.get('/admin/presence-debug', (_req, res) => {
  const activeSockets = Array.from(io.sockets.sockets.keys())
  
  res.json({
    onlineUsers: Array.from(onlineUsers.keys()),
    userConnectionCounts: Object.fromEntries(userConnectionCounts),
    socketUserMap: Object.fromEntries(socketUserMap),
    anonymousConnectionCounts: Object.fromEntries(anonymousConnectionCounts),
    activeSockets: activeSockets.length,
    timestamp: Date.now()
  })
})

const port = Number(process.env.PORT) || 4000

server.listen(port, () => {
  console.log(`Socket server listening on port ${port}`)
})
