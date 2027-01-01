'use client'

import { useCallback, useEffect } from 'react'
import { io, Socket } from 'socket.io-client'
import { useAuthStore } from '@/store/useAuthStore'
import { useTimerStore } from '@/store/useTimerStore'
import { SessionStatus, type ActiveSession, type ChatMessage, type User } from '@/types'
import { useFocusPreferencesStore } from '@/store/useFocusPreferencesStore'
import { useConnectionStore } from '@/store/useConnectionStore'
import { receivePairs, refreshActivePairs } from '@/hooks/useRoomSessions'
import { getOrCreateAnonymousId, getAnonymousUsername } from '@/lib/anonymousUser'

// Singleton socket to avoid multiple connections per tab
let sharedSocket: Socket | null = null

export type ChatMessageEvent =
  | (ChatMessage & { type: 'system' })
  | (Pick<ChatMessage, 'id' | 'userId' | 'roomId'> & { type?: 'message'; savedMessageId: string })

type SessionEnd = {
  sessionId: string
  reason: 'manual' | 'completed' | 'reset'
  removeActivity?: boolean
  session?: ActiveSession
}
type SessionEvent = {
  name: 'session-start' | 'session-end'
  ownerId: string
  payload: (ActiveSession & { activityOnly: true }) | SessionEnd
}
// Keep lifecycle events until acknowledged; snapshots themselves are replaceable.
const pendingSessionEvents: SessionEvent[] = []
const sessionSnapshots = new Map<string, ActiveSession>()
const inFlightSessionEvents = new Set<SessionEvent>()
// Friends to signal once the socket is back.
const unsentFriends = new Set<string>()

const currentOwnerId = () => useAuthStore.getState().user?.id ?? getOrCreateAnonymousId()

const flushSessionEvents = () => {
  if (useFocusPreferencesStore.getState().offline || !sharedSocket?.connected) return
  const ownerId = currentOwnerId()
  for (const event of pendingSessionEvents) {
    if (event.ownerId !== ownerId || inFlightSessionEvents.has(event)) continue
    inFlightSessionEvents.add(event)
    sharedSocket.timeout(10000).emit(event.name, event.payload, (error: Error | null, accepted?: boolean) => {
      inFlightSessionEvents.delete(event)
      if (!error && accepted) {
        const index = pendingSessionEvents.indexOf(event)
        if (index !== -1) pendingSessionEvents.splice(index, 1)
        if (event.name === 'session-end') {
          sessionSnapshots.delete((event.payload as SessionEnd).sessionId)
        }
      } else {
        window.setTimeout(flushSessionEvents, 2000)
      }
    })
  }
}

const getSocketUrl = () => process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000'

const buildPresencePayload = (user: User | null): { userId: string | null; anonymousId?: string | null; username?: string; avatarUrl?: string | null } => {
  if (user?.id) {
    return { userId: user.id, username: user.username ?? undefined, avatarUrl: user.avatarUrl ?? null, anonymousId: null }
  }
  const anonymousId = getOrCreateAnonymousId()
  return { userId: null, anonymousId, username: getAnonymousUsername(), avatarUrl: null }
}

// Every session snapshot carries the latest public profile data.
const withSessionProfile = (session: ActiveSession): ActiveSession => {
  const user = useAuthStore.getState().user
  return {
    ...session,
    userId: session.userId,
    username: user?.username ?? getAnonymousUsername(),
    avatarUrl: user?.avatarUrl,
    experience: user?.experience ?? 0,
    isPro: Boolean(user?.isPro && (!user.proExpiresAt || new Date(user.proExpiresAt) > new Date())),
    platform: /iPhone|Android.+Mobile/.test(navigator.userAgent) ? 'mobile' : undefined,
  }
}

const syncCurrentSession = () => {
  if (useFocusPreferencesStore.getState().offline || !sharedSocket?.connected) return
  const { currentSession, timeRemaining, isRunning } = useTimerStore.getState()
  if (!currentSession || timeRemaining <= 0 || currentSession.id.startsWith('temp_')) return
  if (currentSession.userId !== currentOwnerId()) return
  if (currentSession.status !== SessionStatus.ACTIVE && currentSession.status !== SessionStatus.PAUSED) return

  const remaining = isRunning
    ? Math.max(0, currentSession.duration * 60 - Math.floor((Date.now() - new Date(currentSession.startedAt).getTime()) / 1000))
    : timeRemaining
  if (remaining <= 0) return

  const snapshot = withSessionProfile({
    ...currentSession,
    username: '',
    timeRemaining: remaining,
    status: isRunning ? SessionStatus.ACTIVE : SessionStatus.PAUSED,
  })
  sessionSnapshots.set(snapshot.id, snapshot)
  sharedSocket.emit('session-sync', { ...snapshot, token: useAuthStore.getState().token ?? undefined })
}

// The admin dashboard only reads public snapshots. Its socket never owns a timer or joins presence.
function createLiveSocket(mode: 'observer' | 'workspace') {
  const socket = io(getSocketUrl(), {
    path: '/socket',
    transports: ['websocket', 'polling'],
    timeout: 5000,
    reconnectionDelay: 2000,
    reconnectionDelayMax: 10000,
    withCredentials: true,
  })
  const { setActiveSessions } = useTimerStore.getState()
  const { setConnectionStatus, setOnlineUsersFromList, updateUserPresence, resetPresence, setPresenceCounts } = useConnectionStore.getState()

  socket.on('session-update', (sessions: ActiveSession[]) => {
    if (mode === 'observer' || !useFocusPreferencesStore.getState().offline) setActiveSessions(sessions)
  })

  socket.on('pairs-update', receivePairs)

  socket.on('user-online', (data: { userId: string, online: boolean }) => {
    updateUserPresence(data.userId, data.online)
  })

  socket.on('online-users', (payload: { userIds?: string[]; anonymousIds?: string[]; userCount?: number; anonymousCount?: number; total?: number }) => {
    if (payload.userIds) setOnlineUsersFromList(payload.userIds, payload.anonymousIds)
    setPresenceCounts({
      userCount: payload.userCount,
      anonymousCount: payload.anonymousCount,
      total: payload.total
    })
  })

  const reset = () => {
    setActiveSessions([])
    resetPresence()
    receivePairs(null)
    setConnectionStatus(false)
  }
  socket.on('connect_error', reset)
  socket.on('disconnect', reset)
  socket.on('connect', () => {
    socket.emit('get-online-users')
    if (mode === 'observer' || !useFocusPreferencesStore.getState().offline) socket.emit('get-active-sessions')
    setConnectionStatus(true)
  })

  return socket
}

export function useAdminLiveMetrics(allowed: boolean) {
  useEffect(() => {
    if (!allowed) return
    const socket = createLiveSocket('observer')
    return () => {
      socket.disconnect()
      socket.off()
    }
  }, [allowed])
}

function connectWorkspaceSocket() {
  useFocusPreferencesStore.getState().hydrate()
  const socket = createLiveSocket('workspace')
  sharedSocket = socket
  const { setActiveSessions } = useTimerStore.getState()

  socket.on('friends-changed', () => window.dispatchEvent(new Event('pomo:friends-changed')))
  socket.on('groups-changed', () => window.dispatchEvent(new Event('pomo:groups-changed')))

  const unsubscribePreferences = useFocusPreferencesStore.subscribe((state, previous) => {
    // Going offline also hides your pair, once the account has saved it.
    if (previous.syncStatus === 'saving' && state.syncStatus === 'saved') socket.emit('pairs-changed')
    if (state.offline === previous.offline) return
    if (state.offline) {
      pendingSessionEvents.length = 0
      sessionSnapshots.clear()
      // Remove snapshots queued while disconnected so reconnection cannot reveal them.
      const sessionEvents = new Set(['session-start', 'session-end', 'session-sync', 'session-pause', 'timer-tick'])
      socket.sendBuffer = socket.sendBuffer.filter(packet => !sessionEvents.has(packet.data?.[0]))
      setActiveSessions([])
      // The existing server disconnect lifecycle removes this socket's public session.
      // Reconnect for chat, but the offline guards prevent republishing the timer.
      socket.disconnect()
      socket.connect()
    } else {
      syncCurrentSession()
      if (socket.connected) socket.emit('get-active-sessions')
    }
  })

  let missedSignals = false
  const missSignals = () => { missedSignals = true }
  socket.on('disconnect', missSignals)
  socket.on('connect_error', missSignals)

  // Socket.IO fires connect on both initial connection and every reconnect.
  socket.on('connect', () => {
    socket.emit('join-presence', buildPresencePayload(useAuthStore.getState().user))
    const friendIds = Array.from(unsentFriends)
    unsentFriends.clear()
    friendIds.forEach(notifyFriendsChanged)
    if (missedSignals) {
      window.dispatchEvent(new Event('pomo:friends-changed'))
      window.dispatchEvent(new Event('pomo:groups-changed'))
    }
    missedSignals = false
    flushSessionEvents()
    syncCurrentSession()
  })

  // Subscribe once, regardless of how many components use this hook.
  const unsubscribeAuth = useAuthStore.subscribe((state, previous) => {
    if (state.user === previous.user) return
    let timer = useTimerStore.getState()
    const convertedId = state.convertedAnonymousId
    if (state.user && convertedId && convertedId !== state.user.id) {
      const registeredId = state.user.id
      sessionSnapshots.forEach((snapshot) => {
        if (snapshot.userId === convertedId) snapshot.userId = registeredId
      })
      for (const event of pendingSessionEvents) {
        if (event.ownerId !== convertedId) continue
        event.ownerId = registeredId
        if ('userId' in event.payload) event.payload.userId = registeredId
        else if (event.payload.session) event.payload.session.userId = registeredId
      }
      if (timer.currentSession?.userId === convertedId) {
        useTimerStore.setState({ currentSession: { ...timer.currentSession, userId: registeredId } })
        timer = useTimerStore.getState()
      }
    }
    if (timer.currentSession && timer.currentSession.userId !== currentOwnerId()) {
      sessionSnapshots.delete(timer.currentSession.id)
      timer.cancelSession()
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.controller?.postMessage({ type: 'STOP_TIMER' })
      }
    }
    if (!socket.connected) return
    socket.emit('join-presence', buildPresencePayload(state.user))
    flushSessionEvents()
    syncCurrentSession()
  })

  socket.on('session-sync-request', (sessionId: string) => {
    if (useTimerStore.getState().currentSession?.id === sessionId) syncCurrentSession()
  })

  return () => {
    unsubscribePreferences()
    unsubscribeAuth()
    socket.disconnect()
    socket.off()
    sharedSocket = null
  }
}

export function useWorkspaceSocketConnection() {
  useEffect(connectWorkspaceSocket, [])
}

// Only invalidate the other workspace. All private state comes from the authenticated API.
export function notifyFriendsChanged(friendId: string) {
  const { token } = useAuthStore.getState()
  if (!token) return
  if (sharedSocket?.connected) sharedSocket.emit('friends-changed', { token, friendId })
  else unsentFriends.add(friendId)
}

/** Your own pair started, changed phase or ended. */
export function notifyPairsChanged() {
  if (sharedSocket?.connected) sharedSocket.emit('pairs-changed')
  if (!useConnectionStore.getState().pairsLive) void refreshActivePairs().catch(() => {})
}

/** Someone joined, checked in or left. Every page reads the new state from the website itself. */
export function notifyGroupsChanged() {
  if (sharedSocket?.connected) sharedSocket.emit('groups-changed')
}

export function useSocket() {
  const emitSessionStart = (sessionData: ActiveSession) => {
    if (useFocusPreferencesStore.getState().offline) return
    if (sessionData.userId !== currentOwnerId()) return
    const snapshot = withSessionProfile(sessionData)
    sessionSnapshots.set(snapshot.id, snapshot)
    pendingSessionEvents.push({
      name: 'session-start', ownerId: snapshot.userId,
      payload: { ...snapshot, activityOnly: true },
    })
    flushSessionEvents()
    syncCurrentSession()
  }

  const emitSessionSync = useCallback((sessionData: ActiveSession) => {
    if (useFocusPreferencesStore.getState().offline) return
    if (sessionData.userId !== currentOwnerId()) return
    const snapshot = withSessionProfile(sessionData)
    sessionSnapshots.set(snapshot.id, snapshot)
    if (sharedSocket?.connected) sharedSocket.emit('session-sync', { ...snapshot, token: useAuthStore.getState().token ?? undefined })
  }, [])

  const emitSessionPause = (sessionId: string) => {
    if (useFocusPreferencesStore.getState().offline) return
    if (sharedSocket?.connected) sharedSocket.emit('session-pause', sessionId)
  }

  const emitSessionEnd = (
    sessionId: string,
    reason: 'manual' | 'completed' | 'reset' = 'manual',
    options?: { removeActivity?: boolean }
  ) => {
    if (useFocusPreferencesStore.getState().offline) return
    // After a reload the socket may still advertise a timer from another tab.
    const session = sessionSnapshots.get(sessionId) ?? (reason === 'reset'
      ? useTimerStore.getState().activeSessions.find(item => item.id === sessionId)
      : undefined)
    if (!session || session.userId !== currentOwnerId()) return
    pendingSessionEvents.push({
      name: 'session-end', ownerId: session.userId,
      payload: { sessionId, reason, session, ...options },
    })
    flushSessionEvents()
  }

  const emitTimerTick = (sessionId: string, timeRemaining: number) => {
    if (useFocusPreferencesStore.getState().offline) return
    if (sharedSocket?.connected) sharedSocket.emit('timer-tick', { sessionId, timeRemaining })
  }

  // Chat API
  const sendChatMessage = (payload: { savedMessageId: string; roomId?: string | null }) => {
    const { user, token, isAuthenticated } = useAuthStore.getState()
    if (!isAuthenticated || !user || user.isAnonymous || !token) return
    sharedSocket?.emit('chat-send', { ...payload, token })
  }

  const requestChatHistory = (payload?: { roomId?: string | null }) => {
    sharedSocket?.emit('chat-history', { ...payload, token: useAuthStore.getState().token ?? undefined })
  }

  const onChatMessage = useCallback((handler: (message: ChatMessageEvent) => void) => {
    sharedSocket?.on('chat-new', handler)
  }, [])

  const offChatMessage = useCallback((handler: (message: ChatMessageEvent) => void) => {
    sharedSocket?.off('chat-new', handler)
  }, [])

  const onChatHistory = (handler: (messages: ChatMessage[]) => void) => {
    sharedSocket?.on('chat-history', handler)
  }

  const offChatHistory = (handler: (messages: ChatMessage[]) => void) => {
    sharedSocket?.off('chat-history', handler)
  }

  const onChatRemove = useCallback((handler: (messageId: string) => void) => {
    sharedSocket?.on('chat-remove', handler)
  }, [])

  const offChatRemove = useCallback((handler: (messageId: string) => void) => {
    sharedSocket?.off('chat-remove', handler)
  }, [])

  const emitChatTyping = (isTyping: boolean, meta?: { username?: string; avatarUrl?: string | null; userId?: string | null; roomId?: string | null }) => {
    const { user, token, isAuthenticated } = useAuthStore.getState()
    if (!isAuthenticated || !user || user.isAnonymous || !token) return
    sharedSocket?.emit('chat-typing', { isTyping, ...meta, token })
  }

  const onChatTyping = (handler: (payload: { username: string; isTyping: boolean }) => void) => {
    sharedSocket?.on('chat-typing', handler)
  }

  const offChatTyping = (handler: (payload: { username: string; isTyping: boolean }) => void) => {
    sharedSocket?.off('chat-typing', handler)
  }

  // Tomato throw
  const emitTomatoThrow = (payload: { fromUserId: string; toUserId: string; fromUsername: string; x?: number; y?: number }) => {
    sharedSocket?.emit('tomato-throw', payload)
  }

  const onTomatoReceive = (handler: (payload: { id: string; fromUserId: string; toUserId: string; fromUsername: string; timestamp: number; x?: number; y?: number }) => void) => {
    sharedSocket?.on('tomato-receive', handler)
  }

  const offTomatoReceive = (handler: (payload: { id: string; fromUserId: string; toUserId: string; fromUsername: string; timestamp: number; x?: number; y?: number }) => void) => {
    sharedSocket?.off('tomato-receive', handler)
  }

  // Reactions
  const emitReactionSet = (payload: { fromUserId: string; toUserId: string; emoji: string }) => {
    sharedSocket?.emit('reaction-set', payload)
  }

  const emitReactionRemove = (payload: { fromUserId: string; toUserId: string }) => {
    sharedSocket?.emit('reaction-remove', payload)
  }

  const requestReactions = useCallback((payload?: { userId?: string | null }) => {
    sharedSocket?.emit('get-reactions', payload)
  }, [])

  const onReactionUpdate = (handler: (payload: { action: 'set' | 'remove'; toUserId: string; fromUserId: string; emoji: string | null; previousEmoji?: string | null; counts: Record<string, number> }) => void) => {
    sharedSocket?.on('reaction-update', handler)
  }

  const offReactionUpdate = (handler: (payload: { action: 'set' | 'remove'; toUserId: string; fromUserId: string; emoji: string | null; previousEmoji?: string | null; counts: Record<string, number> }) => void) => {
    sharedSocket?.off('reaction-update', handler)
  }

  const onReactionSnapshot = (handler: (payload: { countsByTarget: Record<string, Record<string, number>>; myReactionsByTarget?: Record<string, string> }) => void) => {
    sharedSocket?.on('reaction-snapshot', handler)
  }

  const offReactionSnapshot = (handler: (payload: { countsByTarget: Record<string, Record<string, number>>; myReactionsByTarget?: Record<string, string> }) => void) => {
    sharedSocket?.off('reaction-snapshot', handler)
  }

  return {
    emitSessionStart,
    emitSessionSync,
    emitSessionPause,
    emitSessionEnd,
    emitTimerTick,
    // chat
    sendChatMessage,
    requestChatHistory,
    onChatMessage,
    offChatMessage,
    onChatHistory,
    offChatHistory,
    onChatRemove,
    offChatRemove,
    emitChatTyping,
    onChatTyping,
    offChatTyping,
    // tomato
    emitTomatoThrow,
    onTomatoReceive,
    offTomatoReceive,
    // reactions
    emitReactionSet,
    emitReactionRemove,
    requestReactions,
    onReactionUpdate,
    offReactionUpdate,
    onReactionSnapshot,
    offReactionSnapshot
  }
}
