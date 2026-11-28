"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, Clock3, Play, Timer, SendHorizonal, Loader2 } from 'lucide-react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faPaperPlane } from '@fortawesome/free-solid-svg-icons'
import { useRouter } from 'next/navigation'
import { useAuthStore } from '@/store/useAuthStore'
import { useRoomStore } from '@/store/useRoomStore'
import { useSocket } from '@/hooks/useSocket'
import type { ChatMessage } from '@/types'
import Image from 'next/image'
import Link from 'next/link'
import { userProfileHref } from '@/lib/userProfile'
import AuthModal from '@/components/AuthModal'
import { ChatMessagesSkeleton } from '@/components/ChatSkeleton'
import GuestAvatar from '@/components/GuestAvatar'
import ParticipantName, { getParticipantIdentity } from '@/components/ParticipantName'
import { useI18n } from '@/components/I18nProvider'

interface TypingState {
  username: string
  isTyping: boolean
}

interface ChatProps {
  matchHeightSelector?: string
  isVisible?: boolean
  roomId?: string | null
  title?: string
  className?: string
  mode?: 'all' | 'messages' | 'activities'
}

export default function Chat({ matchHeightSelector, isVisible = true, roomId, title, className = '', mode = 'all' }: ChatProps) {
  const router = useRouter()
  const { t, language } = useI18n()
  const copy = language === 'es'
    ? { title: 'Chat general', empty: 'Aún no hay mensajes. ¡Sé el primero!', placeholder: 'Escribe un mensaje…', send: 'Enviar mensaje', error: 'No se pudieron cargar los mensajes.', retry: 'Reintentar' }
    : { title: 'General Chat', empty: 'No messages. Be the first!', placeholder: 'Write a message…', send: 'Send message', error: 'Could not load messages.', retry: 'Try again' }
  const activityEmpty = language === 'es' ? 'Todavía no hay actividad.' : 'No activity yet.'
  const matchesMode = (message: ChatMessage) => {
    if (message.type !== 'system') return mode !== 'activities'
    return mode !== 'messages' && (message.action?.type === 'work_start' || message.action?.type === 'time_tracking_start')
  }
  const { user, token, isAuthenticated } = useAuthStore()
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false)
  const canWrite = isAuthenticated && Boolean(user && !user.isAnonymous) && Boolean(token)
  const selectedRoomId = useRoomStore(state => state.currentRoomId)
  const currentRoomId = roomId === undefined ? selectedRoomId : roomId
  const {
    sendChatMessage,
    onChatMessage,
    offChatMessage,
    onChatRemove,
    offChatRemove,
    emitChatTyping,
    onChatTyping,
    offChatTyping
  } = useSocket()

  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState("")
  const [loading, setLoading] = useState(true)
  const [historyError, setHistoryError] = useState(false)
  const [historyRetry, setHistoryRetry] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [typing, setTyping] = useState<TypingState | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [matchedHeight, setMatchedHeight] = useState<number | undefined>(undefined)
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const [oldestMessageId, setOldestMessageId] = useState<string | null>(null)
  const currentRoomIdRef = useRef<string | null>(currentRoomId ?? null)

  useEffect(() => {
    if (!isVisible) return
    const frame = requestAnimationFrame(() => {
      const list = listRef.current
      if (list) list.scrollTop = list.scrollHeight
    })
    return () => cancelAnimationFrame(frame)
  }, [isVisible])

  useEffect(() => {
    currentRoomIdRef.current = currentRoomId ?? null
  }, [currentRoomId])

  const getActionColor = (actionType?: string) => {
    switch (actionType) {
      case 'work_start':
        return 'text-red-600 dark:text-red-400'
      case 'break_start':
        return 'text-green-600 dark:text-green-400'
      case 'long_break_start':
        return 'text-blue-600 dark:text-blue-400'
      case 'session_complete':
        return 'text-emerald-600 dark:text-emerald-400'
      case 'time_tracking_start':
        return 'text-indigo-600 dark:text-indigo-400'
      default:
        return 'text-slate-600 dark:text-slate-400'
    }
  }

  useEffect(() => {
    // Height matching with timer panel
    if (!matchHeightSelector) return
    if (typeof window === 'undefined') return

    const el = document.querySelector(matchHeightSelector) as HTMLElement | null
    if (!el) return

    const apply = () => {
      setMatchedHeight(el.getBoundingClientRect().height)
    }

    apply()

    const ro = new ResizeObserver(() => apply())
    ro.observe(el)

    window.addEventListener('resize', apply)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', apply)
    }
  }, [matchHeightSelector])

  useEffect(() => {
    if (!isVisible) return
    const handleNew = (msg: ChatMessage) => {
      const roomId = currentRoomIdRef.current
      if ((msg.roomId ?? null) !== roomId || !matchesMode(msg)) return
      setMessages((prev) => [...prev.slice(-99), msg])
      scrollToBottomSmooth()

    }

    const handleRemove = (messageId: string) => {
      setMessages((prev) => prev.filter((msg) => msg.id !== messageId))
    }

    const handleTyping = (payload: { username: string; isTyping: boolean; roomId?: string | null }) => {
      const roomId = currentRoomIdRef.current
      if (mode === 'activities' || (payload.roomId ?? null) !== roomId) return
      if (!payload.isTyping) {
        setTyping(null)
        return
      }
      setTyping({ username: payload.username, isTyping: true })
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
      typingTimeoutRef.current = setTimeout(() => setTyping(null), 2500)
    }

    onChatMessage(handleNew)
    onChatRemove(handleRemove)
    onChatTyping(handleTyping)

    return () => {
      offChatMessage(handleNew)
      offChatRemove(handleRemove)
      offChatTyping(handleTyping)
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible, mode])

  useEffect(() => {
    if (!isVisible) return
    const controller = new AbortController()
    // On opening or room change: reset and reload history
    setLoading(true)
    setHistoryError(false)
    setTyping(null)
    setMessages([])
    setHasMore(true)
    setOldestMessageId(null)

    const roomQuery = currentRoomId ? `&roomId=${encodeURIComponent(currentRoomId)}` : ''
    fetch(`/api/chat/messages?take=20&mode=${mode}${roomQuery}`, { signal: controller.signal, headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => r.ok ? r.json() : null)
      .then((data: { items: ChatMessage[]; hasMore: boolean; nextCursor: string | null } | null) => {
        if (controller.signal.aborted) return
        if (data?.items) {
          setMessages(data.items)
          setHasMore(data.hasMore)
          setOldestMessageId(data.nextCursor)
          setLoading(false)
          scrollToBottom()
        } else {
          setHistoryError(true)
          setLoading(false)
        }
      })
      .catch(() => { if (!controller.signal.aborted) { setHistoryError(true); setLoading(false) } })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentRoomId, isVisible, token, historyRetry, mode])

  const scrollToBottom = () => {
    requestAnimationFrame(() => {
      if (listRef.current) {
        listRef.current.scrollTop = listRef.current.scrollHeight
      }
    })
  }

  const scrollToBottomSmooth = () => {
    requestAnimationFrame(() => {
      if (listRef.current) {
        listRef.current.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
      }
    })
  }

  const loadMoreMessages = useCallback(async () => {
    if (!hasMore || loadingMore || !oldestMessageId) return

    setLoadingMore(true)
    
    try {
      const roomQuery = currentRoomId ? `&roomId=${encodeURIComponent(currentRoomId)}` : ''
      const response = await fetch(`/api/chat/messages?take=20&mode=${mode}&cursor=${oldestMessageId}${roomQuery}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      if (!response.ok) throw new Error('Failed to load messages')
      
      const data: { items: ChatMessage[]; hasMore: boolean; nextCursor: string | null } = await response.json()
      
      if (currentRoomIdRef.current !== currentRoomId) return

      // Сохраняем текущую высоту скролла
      const scrollContainer = listRef.current
      if (!scrollContainer) return
      
      const oldScrollHeight = scrollContainer.scrollHeight
      const oldScrollTop = scrollContainer.scrollTop
      
      // Добавляем старые сообщения в начало
      setMessages(prev => [...data.items, ...prev])
      setHasMore(data.hasMore)
      setOldestMessageId(data.nextCursor)
      
      // Восстанавливаем позицию скролла после добавления новых сообщений
      requestAnimationFrame(() => {
        if (scrollContainer) {
          const newScrollHeight = scrollContainer.scrollHeight
          scrollContainer.scrollTop = oldScrollTop + (newScrollHeight - oldScrollHeight)
        }
      })
    } catch (error) {
      console.error('Error loading more messages:', error)
    } finally {
      setLoadingMore(false)
    }
  }, [hasMore, loadingMore, oldestMessageId, currentRoomId, token, mode])

  // Обработчик скролла для определения когда загружать старые сообщения
  useEffect(() => {
    const scrollContainer = listRef.current
    if (!scrollContainer) return

    const handleScroll = () => {
      // Если прокрутили близко к верху (в пределах 100px)
      if (scrollContainer.scrollTop < 100 && hasMore && !loadingMore) {
        loadMoreMessages()
      }
    }

    scrollContainer.addEventListener('scroll', handleScroll)
    return () => scrollContainer.removeEventListener('scroll', handleScroll)
  }, [hasMore, loadingMore, loadMoreMessages, oldestMessageId])

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canWrite) {
      setIsAuthModalOpen(true)
      return
    }
    const text = input.trim()
    if (!text) return

    // Optimistic UI update
    const optimisticMessage: ChatMessage = {
      id: `temp-${Date.now()}`,
      userId: user?.id || null,
      username: user?.username || 'Guest',
      avatarUrl: user?.avatarUrl || undefined,
      roomId: currentRoomId ?? null,
      text,
      timestamp: Date.now(),
      type: 'message'
    }
    setMessages(prev => [...prev, optimisticMessage])
    setInput("")
    scrollToBottomSmooth()

    try {
      // Save to database
      const response = await fetch('/api/chat/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          userId: user?.id || null,
          username: user?.username || 'Guest',
          roomId: currentRoomId ?? null,
          text
        })
      })

      if (response.ok) {
        const savedMessage = await response.json() as ChatMessage
        window.dispatchEvent(new CustomEvent('pomo:chat-saved', { detail: savedMessage }))
        // Replace optimistic message with real one
        setMessages(prev => prev.map(m =>
          m.id === optimisticMessage.id
            ? { ...savedMessage, avatarUrl: savedMessage.avatarUrl ?? user?.avatarUrl }
            : m
        ))
        // Send via socket for other users
        sendChatMessage({
          text,
          userId: user?.id || null,
          roomId: currentRoomId ?? null,
          username: user?.username || 'Guest',
          avatarUrl: user?.avatarUrl ?? null
        })
      } else {
        if (response.status === 401 || response.status === 403) setIsAuthModalOpen(true)
        throw new Error('Failed to save message')
      }
    } catch (error) {
      console.error('Error saving message:', error)
      // Remove optimistic message on error
      setMessages(prev => prev.filter(m => m.id !== optimisticMessage.id))
      setInput(current => current || text)
    }
  }

  const onInputChange = (v: string) => {
    setInput(v)
    if (!canWrite) return
    emitChatTyping(true, {
      userId: user?.id || null,
      username: user?.username || 'Guest',
      avatarUrl: user?.avatarUrl ?? null,
      roomId: currentRoomId ?? null
    })
  }

  const meName = useMemo(() => user?.username ?? 'Guest', [user])

  // Группируем сообщения по датам
  const messagesWithDates = useMemo(() => {
    const result: Array<ChatMessage | { type: 'date'; date: string }> = []
    let lastDate: string | null = null

    messages.filter(matchesMode).forEach((msg) => {
      const msgDate = new Date(msg.timestamp).toLocaleDateString(language === 'es' ? 'es-ES' : 'en-US', {
        day: 'numeric',
        month: 'short'
      })

      if (msgDate !== lastDate) {
        result.push({ type: 'date', date: msgDate })
        lastDate = msgDate
      }

      result.push(msg)
    })

    return result
  }, [messages, mode, language])

  return (
    <div ref={containerRef} className={`bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700 h-[600px] flex flex-col ${className}`}>
      {/* Header */}
      {mode === 'activities' ? <header className="community-panel-heading room-activities-heading">
        <h2><Activity size={18} aria-hidden="true" />{title ?? (language === 'es' ? 'Actividad' : 'Activities')}</h2>
      </header> : <div className="p-4 sm:p-6 border-b border-gray-200 dark:border-slate-700">
        <div className="flex items-center justify-between">
          <h3 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white">{title ?? copy.title}</h3>
          <div className="flex items-center space-x-2">
            <div className="w-2 h-2 bg-green-400 rounded-full pulse-dot"></div>
            {/* <span className="text-sm text-gray-600 dark:text-slate-300">online participants</span> */}
          </div>
        </div>
      </div>}

      {/* Messages */}
      <div ref={listRef} className={`chat-messages flex-1 ${mode === 'activities' ? 'room-activities-list' : 'p-4 space-y-4'}`}>
        {loadingMore && (
          <div className="flex justify-center py-2">
            <Loader2 className="w-5 h-5 animate-spin text-gray-400 dark:text-slate-500" />
          </div>
        )}
        {loading ? (
          <ChatMessagesSkeleton />
        ) : historyError ? (
          <div className="text-center py-6" role="alert"><p>{copy.error}</p><button type="button" className="community-button mt-3" onClick={() => setHistoryRetry(value => value + 1)}>{copy.retry}</button></div>
        ) : messagesWithDates.length === 0 ? (
          <div className="text-center text-gray-500 dark:text-slate-400 py-6">{mode === 'activities' ? activityEmpty : copy.empty}</div>
        ) : (
          messagesWithDates.map((item, idx) => {
            // Date separator
            if ('type' in item && item.type === 'date') {
              return (
                <div key={`date-${idx}`} className={mode === 'activities' ? 'room-activities-date' : 'flex justify-center my-4'}>
                  <div className={mode === 'activities' ? undefined : 'px-3 py-1 bg-gray-100 dark:bg-slate-700 rounded-full text-xs font-medium text-gray-600 dark:text-slate-300'}>
                    {item.date}
                  </div>
                </div>
              )
            }

            // Message (system or regular)
            const m = item as ChatMessage

            const systemAllowedActions = ['work_start', 'time_tracking_start']
            if (m.type === 'system' && (!m.action?.type || !systemAllowedActions.includes(m.action.type))) {
              return null
            }
            const actionTime = new Date(m.timestamp).toLocaleTimeString('ru-RU', {
              hour: '2-digit',
              minute: '2-digit'
            })
            const taskLabel = m.action?.task?.trim()
            const { isGuest, displayName } = getParticipantIdentity(m.username, t.activeSessions.guest)

            if (mode === 'activities') {
              const tracking = m.action?.type === 'time_tracking_start'
              const label = language === 'es'
                ? (tracking ? 'Cronómetro iniciado' : 'Enfoque iniciado')
                : (tracking ? 'Tracking started' : 'Focus started')
              return <article key={m.id} className={`room-activity${tracking ? ' room-activity-tracking' : ''}`}>
                <div className="room-activity-top">
                  <strong className="room-activity-name" title={displayName}>{m.userId ? <Link href={userProfileHref({ id: m.userId, username: m.username })}><ParticipantName username={m.username} guestLabel={t.activeSessions.guest} /></Link> : displayName}</strong>
                  <span className="room-activity-badge">{tracking ? <Timer size={12} aria-hidden="true" /> : <Play size={12} aria-hidden="true" />}{label}</span>
                  <time dateTime={new Date(m.timestamp).toISOString()}>{new Date(m.timestamp).toLocaleTimeString(language === 'es' ? 'es-ES' : 'en-US', { hour: '2-digit', minute: '2-digit', hour12: false })}</time>
                </div>
                {(taskLabel || (!tracking && Boolean(m.action?.duration))) && <div className="room-activity-detail">
                  {taskLabel && <span className="room-activity-task" title={taskLabel}>{taskLabel}</span>}
                  {!tracking && Boolean(m.action?.duration) && <span className="room-activity-duration"><Clock3 size={12} aria-hidden="true" />{m.action?.duration} min</span>}
                </div>}
              </article>
            }

            return (
              <div key={m.id}>
                {m.type === 'system' ? (
                  <div className="flex items-start space-x-3">
                    <button
                      type="button"
                      onClick={() => m.userId && router.push(`/user/${m.userId}`)}
                      disabled={!m.userId}
                      aria-label={displayName}
                      className="w-8 h-8 rounded-full overflow-hidden flex-shrink-0 cursor-pointer hover:opacity-80 transition-opacity focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-default disabled:hover:opacity-100"
                    >
                      {m.avatarUrl ? (
                        <Image
                          src={m.avatarUrl}
                          alt=""
                          width={32}
                          height={32}
                          className="w-full h-full object-cover"
                        />
                      ) : isGuest ? (
                        <GuestAvatar userId={m.userId ?? m.username} />
                      ) : (
                        <div className="w-full h-full bg-gray-300 dark:bg-slate-600 flex items-center justify-center text-gray-700 dark:text-slate-200 font-semibold">
                          {m.username.charAt(0).toUpperCase()}
                        </div>
                      )}
                    </button>
                    <div className="flex-1">
                      <div className="flex items-center space-x-2 mb-1">
                        <button
                          type="button"
                          onClick={() => m.userId && router.push(`/user/${m.userId}`)}
                          disabled={!m.userId}
                          className="text-left text-sm font-medium text-gray-900 dark:text-white cursor-pointer hover:text-red-500 dark:hover:text-red-400 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-default disabled:hover:text-current"
                        >
                          <ParticipantName username={m.username} guestLabel={t.activeSessions.guest} />
                        </button>
                        <span className="text-xs text-gray-500 dark:text-slate-400">
                          {actionTime}
                        </span>
                      </div>
                      <div className={`text-sm font-semibold ${getActionColor(m.action?.type)}`}>
                        {m.action?.type === 'time_tracking_start'
                          ? `started a time tracking session "${taskLabel || 'focus'}"`
                          : `started a ${taskLabel || 'focus'} session${m.action?.duration ? ` for ${m.action.duration} min` : ''}`}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start space-x-3">
                    {m.avatarUrl ? (
                      <Image 
                        src={m.avatarUrl} 
                        alt={m.username}
                        width={32}
                        height={32}
                        onClick={() => m.userId && router.push(`/user/${m.userId}`)}
                        className="w-8 h-8 rounded-full object-cover flex-shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
                      />
                    ) : (
                      <div 
                        onClick={() => m.userId && router.push(`/user/${m.userId}`)}
                        className="w-8 h-8 rounded-full bg-gray-300 dark:bg-slate-600 flex items-center justify-center text-gray-700 dark:text-slate-200 font-semibold flex-shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
                      >
                        {m.username.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="flex-1">
                      <div className="flex items-center space-x-2 mb-1">
                        <span 
                          onClick={() => m.userId && router.push(`/user/${m.userId}`)}
                          className="text-sm font-medium text-gray-900 dark:text-white cursor-pointer hover:text-red-500 dark:hover:text-red-400 transition-colors"
                        >
                          {m.username}
                        </span>
                        <span className="text-xs text-gray-500 dark:text-slate-400">
                          {new Date(m.timestamp).toLocaleTimeString('ru-RU', {
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </span>
                      </div>
                      <div className="text-sm text-gray-700 dark:text-slate-300">{m.text}</div>
                    </div>
                  </div>
                )}
              </div>
            )
          })
        )}

        {mode !== 'activities' && typing && (
          <div className="text-xs text-gray-500 dark:text-slate-400">{typing.username} is typing...</div>
        )}
      </div>

      {/* Input */}
      {mode !== 'activities' && <form noValidate onSubmit={onSubmit} className="p-4 border-t border-gray-200 dark:border-slate-700">
        <div className="flex items-center space-x-3">
          {user?.avatarUrl ? (
            <Image 
              src={user.avatarUrl} 
              alt={meName}
              width={32}
              height={32}
              className="w-8 h-8 rounded-full object-cover flex-shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-gray-300 dark:bg-slate-600 flex items-center justify-center text-gray-700 dark:text-slate-200 font-semibold flex-shrink-0">
              {meName.charAt(0).toUpperCase()}
            </div>
          )}
          <div className="flex-1 relative">
            <input 
              value={input}
              onChange={(e) => onInputChange(e.target.value)}
              placeholder={copy.placeholder}
              aria-label={copy.placeholder}
              maxLength={1000}
              className="w-full bg-gray-50 dark:bg-slate-700 border border-gray-200 dark:border-slate-600 rounded-xl px-4 py-2 text-sm text-gray-900 dark:text-white placeholder:text-gray-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent pr-10"
            />
            <button 
              type="submit"
              aria-label={copy.send}
              className="absolute right-2 top-1/2 transform -translate-y-1/2 text-gray-400 dark:text-slate-500 hover:text-red-500 dark:hover:text-red-400 transition-colors"
            >
              <FontAwesomeIcon icon={faPaperPlane} />
            </button>
          </div>
        </div>
      </form>}
      <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} initialMode="register" />
    </div>
  )
}
