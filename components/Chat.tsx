"use client"

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Activity, Clock3, Play, Timer, Smile, Reply, X, SendHorizonal, Loader2 } from 'lucide-react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faPaperPlane } from '@fortawesome/free-solid-svg-icons'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { useAuthStore } from '@/store/useAuthStore'
import { useRoomStore } from '@/store/useRoomStore'
import { useSocket, type ChatMessageEvent } from '@/hooks/useSocket'
import type { ChatMessage, ChatReply } from '@/types'
import Image from 'next/image'
import Link from 'next/link'
import { userProfileHref } from '@/lib/userProfile'
import AuthModal from '@/components/AuthModal'
import { ChatMessagesSkeleton } from '@/components/ChatSkeleton'
import GuestAvatar from '@/components/GuestAvatar'
import ParticipantName, { getParticipantIdentity } from '@/components/ParticipantName'
import { useI18n } from '@/components/I18nProvider'
import { normalizeChatText } from '@/lib/chatPosting'

const EmojiPicker = dynamic(() => import('emoji-picker-react'), { ssr: false })

function ReplyQuote({ message }: { message: ChatReply }) {
  return (
    <blockquote className="min-w-0 flex-1 border-l-2 border-red-400 pl-2 text-xs text-gray-600 dark:text-slate-300">
      <strong className="block truncate" dir="auto">{message.username}</strong>
      <span className="block truncate" dir="auto">{message.text}</span>
    </blockquote>
  )
}

// Set to true to show started sessions in the general chat again.
const SHOW_STARTED_SESSIONS = false

type DisplayMessage = ChatMessage & { unsaved?: boolean }
type HistoryCursor = Pick<ChatMessage, 'id' | 'timestamp'>

function oldestCursor(items: ChatMessage[]): HistoryCursor | null {
  const oldest = items[0]
  return oldest ? { id: oldest.id, timestamp: oldest.timestamp } : null
}

function withoutDeletedMessages(messages: DisplayMessage[], deletedIds: ReadonlySet<string>) {
  return messages.filter(message => !deletedIds.has(message.id)).map(message =>
    message.replyTo && deletedIds.has(message.replyTo.id) ? { ...message, replyTo: null } : message
  )
}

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

export default function Chat({ matchHeightSelector, isVisible = true, roomId, title, className = '', mode = SHOW_STARTED_SESSIONS ? 'all' : 'messages' }: ChatProps) {
  const router = useRouter()
  const { t, language } = useI18n()
  const copy = language === 'es'
    ? { title: 'Chat general', empty: 'Aún no hay mensajes. ¡Sé el primero!', placeholder: 'Escribe un mensaje…', send: 'Enviar mensaje', error: 'No se pudieron cargar los mensajes.', retry: 'Reintentar' }
    : { title: 'General Chat', empty: 'No messages. Be the first!', placeholder: 'Write a message…', send: 'Send message', error: 'Could not load messages.', retry: 'Try again' }
  const emojiLabel = language === 'es' ? 'Insertar emoji' : 'Insert emoji'
  const activityEmpty = language === 'es' ? 'Todavía no hay actividad.' : 'No activity yet.'
  const matchesMode = (message: Pick<ChatMessage, 'type' | 'action'>) => {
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

  const [messages, setMessages] = useState<DisplayMessage[]>([])
  const deletedMessageIds = useRef(new Set<string>())
  const [{ text: input, replyTo }, setDraft] = useState<{ text: string; replyTo: ChatReply | null }>({ text: '', replyTo: null })
  const [replyError, setReplyError] = useState(false)
  const [languageError, setLanguageError] = useState(false)
  const sendingRef = useRef(false)
  const [sending, setSending] = useState(false)
  const [restriction, setRestriction] = useState<{
    authorId: string
    until: number
    duplicateText: string | null
  } | null>(null)
  const restrictionId = useId()
  const blocked = restriction && restriction.authorId === user?.id &&
    (restriction.duplicateText === null || restriction.duplicateText === normalizeChatText(input))
  const retryTime = blocked ? new Date(restriction.until).toLocaleTimeString(language, {
    hour: 'numeric', minute: '2-digit', second: '2-digit',
  }) : ''
  useEffect(() => {
    if (!restriction) return
    const timer = window.setTimeout(() => setRestriction(null), Math.max(0, restriction.until - Date.now()))
    return () => window.clearTimeout(timer)
  }, [restriction])
  const cancelReplyLabel = language === 'es' ? 'Cancelar respuesta' : 'Cancel reply'
  const replyLabel = (name: string) => language === 'es' ? `Responder a ${name}` : `Reply to ${name}`
  const inputRef = useRef<HTMLInputElement>(null)
  const emojiButtonRef = useRef<HTMLButtonElement>(null)
  const emojiPanelRef = useRef<HTMLDivElement>(null)
  const [emojiOpen, setEmojiOpen] = useState(false)

  useEffect(() => {
    setEmojiOpen(false)
  }, [isVisible, currentRoomId, mode])

  useEffect(() => {
    if (!emojiOpen) return
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && !emojiPanelRef.current?.contains(event.target) && !emojiButtonRef.current?.contains(event.target)) {
        setEmojiOpen(false)
      }
    }
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setEmojiOpen(false)
      emojiButtonRef.current?.focus()
    }
    emojiPanelRef.current?.focus()
    document.addEventListener('focusin', dismissOutside)
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('keydown', dismissOnEscape, true)
    return () => {
      document.removeEventListener('focusin', dismissOutside)
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('keydown', dismissOnEscape, true)
    }
  }, [emojiOpen])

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
  const [historyCursor, setHistoryCursor] = useState<HistoryCursor | null>(null)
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
    setDraft(current => current.replyTo ? { ...current, replyTo: null } : current)
    setReplyError(false)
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
    const controller = new AbortController()
    const handleNew = async (msg: ChatMessageEvent) => {
      const roomId = currentRoomIdRef.current
      if ((msg.roomId ?? null) !== roomId || !matchesMode(msg)) return
      let message: DisplayMessage
      if (msg.type === 'system') {
        message = { ...msg, unsaved: true }
      } else {
        if (!msg.savedMessageId) return
        const query = new URLSearchParams({ messageId: msg.savedMessageId, mode: 'messages' })
        if (roomId) query.set('roomId', roomId)
        try {
          const response = await fetch(`/api/chat/messages?${query}`, {
            signal: controller.signal,
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          })
          if (!response.ok) return
          const { items } = await response.json() as { items: ChatMessage[] }
          if (controller.signal.aborted || !items[0] || items[0].userId !== msg.userId) return
          message = items[0]
        } catch {
          return
        }
      }
      const [visibleMessage] = withoutDeletedMessages([message], deletedMessageIds.current)
      if (!visibleMessage) return
      setMessages(prev => prev.some(item => item.id === visibleMessage.id)
        ? prev
        : [...prev.slice(-99), visibleMessage].sort((a, b) => a.timestamp - b.timestamp))
      scrollToBottomSmooth()
    }

    const handleRemove = (messageId: string) => {
      deletedMessageIds.current.add(messageId)
      setMessages(prev => withoutDeletedMessages(prev, deletedMessageIds.current))
      setDraft(current => current.replyTo?.id === messageId ? { ...current, replyTo: null } : current)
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
      controller.abort()
      offChatMessage(handleNew)
      offChatRemove(handleRemove)
      offChatTyping(handleTyping)
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible, mode, currentRoomId, token])

  useEffect(() => {
    if (!isVisible) return
    const controller = new AbortController()
    // On opening or room change: reset and reload history
    setLoading(true)
    setHistoryError(false)
    setTyping(null)
    setMessages([])
    setHasMore(true)
    setHistoryCursor(null)

    const roomQuery = currentRoomId ? `&roomId=${encodeURIComponent(currentRoomId)}` : ''
    fetch(`/api/chat/messages?take=20&mode=${mode}${roomQuery}`, { signal: controller.signal, headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => r.ok ? r.json() : null)
      .then((data: { items: ChatMessage[]; hasMore: boolean } | null) => {
        if (controller.signal.aborted) return
        if (data?.items) {
          setMessages(withoutDeletedMessages(data.items, deletedMessageIds.current))
          setHasMore(data.hasMore)
          setHistoryCursor(oldestCursor(data.items))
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
    if (!hasMore || loadingMore || !historyCursor) return

    setLoadingMore(true)
    
    try {
      const roomQuery = currentRoomId ? `&roomId=${encodeURIComponent(currentRoomId)}` : ''
      const cursorQuery = `&cursor=${encodeURIComponent(historyCursor.id)}&cursorTimestamp=${historyCursor.timestamp}`
      const response = await fetch(`/api/chat/messages?take=20&mode=${mode}${cursorQuery}${roomQuery}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      if (!response.ok) throw new Error('Failed to load messages')
      
      const data: { items: ChatMessage[]; hasMore: boolean } = await response.json()
      
      if (currentRoomIdRef.current !== currentRoomId) return

      // Сохраняем текущую высоту скролла
      const scrollContainer = listRef.current
      if (!scrollContainer) return
      
      const oldScrollHeight = scrollContainer.scrollHeight
      const oldScrollTop = scrollContainer.scrollTop
      
      // Добавляем старые сообщения в начало
      const olderMessages = withoutDeletedMessages(data.items, deletedMessageIds.current)
      setMessages(prev => [...olderMessages, ...prev])
      setHasMore(data.hasMore)
      setHistoryCursor(oldestCursor(data.items))
      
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
  }, [hasMore, loadingMore, historyCursor, currentRoomId, token, mode])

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
  }, [hasMore, loadingMore, loadMoreMessages])

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canWrite) {
      setIsAuthModalOpen(true)
      return
    }
    const text = input.trim()
    if (!normalizeChatText(text) || sendingRef.current || blocked) return

    sendingRef.current = true
    setSending(true)
    setReplyError(false)
    // Optimistic UI update
    const optimisticMessage: DisplayMessage = {
      unsaved: true,
      id: `temp-${Date.now()}`,
      userId: user?.id || null,
      username: user?.username || 'Guest',
      avatarUrl: user?.avatarUrl || undefined,
      roomId: currentRoomId ?? null,
      text,
      replyTo,
      timestamp: Date.now(),
      type: 'message'
    }
    setMessages(prev => [...prev, optimisticMessage])
    setDraft({ text: '', replyTo: null })
    scrollToBottomSmooth()

    const restoreDraft = (parentUnavailable = false) => {
      setMessages(prev => prev.filter(m => m.id !== optimisticMessage.id))
      if (currentRoomIdRef.current !== (currentRoomId ?? null) || useAuthStore.getState().user?.id !== user?.id) return
      const restoredReply = parentUnavailable || (replyTo && deletedMessageIds.current.has(replyTo.id)) ? null : replyTo
      setDraft(current => current.text || current.replyTo ? current : { text, replyTo: restoredReply })
      if (parentUnavailable) setReplyError(true)
    }
    try {
      // Save to database
      const response = await fetch('/api/chat/messages', {
        method: 'POST',
        signal: AbortSignal.timeout(20_000),
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          userId: user?.id || null,
          username: user?.username || 'Guest',
          roomId: currentRoomId ?? null,
          replyToId: replyTo?.id,
          text
        })
      })

      if (response.ok) {
        const savedMessage = await response.json() as ChatMessage
        window.dispatchEvent(new CustomEvent('pomo:chat-saved', { detail: savedMessage }))
        // Replace optimistic message with real one
        setMessages(prev => withoutDeletedMessages(prev.map(m =>
          m.id === optimisticMessage.id
            ? { ...savedMessage, avatarUrl: savedMessage.avatarUrl ?? user?.avatarUrl }
            : m
        ), deletedMessageIds.current))
        // Send via socket for other users
        sendChatMessage({
          savedMessageId: savedMessage.id,
          roomId: currentRoomId ?? null,
        })
      } else {
        if (response.status === 429 && user) {
          const { error } = await response.json()
          const seconds = Number(response.headers.get('Retry-After'))
          setRestriction({
            authorId: user.id,
            until: Date.now() + (seconds > 0 ? seconds : 1) * 1000,
            duplicateText: error === 'chat_duplicate' ? normalizeChatText(text) : null,
          })
        }
        if (response.status === 401 || response.status === 403) setIsAuthModalOpen(true)
        setLanguageError(response.status === 422)
        restoreDraft(response.status === 409)
      }
    } catch (error) {
      console.error('Error saving message:', error)
      restoreDraft()
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  const onInputChange = (v: string) => {
    setDraft(current => ({ ...current, text: v }))
    setLanguageError(false)
    if (!canWrite) return
    emitChatTyping(true, {
      userId: user?.id || null,
      username: user?.username || 'Guest',
      avatarUrl: user?.avatarUrl ?? null,
      roomId: currentRoomId ?? null
    })
  }

  const insertEmoji = (emoji: string) => {
    const field = inputRef.current
    if (!field) return
    const start = field.selectionStart ?? input.length
    const end = field.selectionEnd ?? start
    const next = input.slice(0, start) + emoji + input.slice(end)
    setEmojiOpen(false)
    field.focus()
    if (next.length > field.maxLength) return
    onInputChange(next)
    requestAnimationFrame(() => field.setSelectionRange(start + emoji.length, start + emoji.length))
  }

  const meName = useMemo(() => user?.username ?? 'Guest', [user])

  // Группируем сообщения по датам
  const messagesWithDates = useMemo(() => {
    const result: Array<DisplayMessage | { type: 'date'; date: string }> = []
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
    <div ref={containerRef} className={`relative bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700 h-[600px] flex flex-col ${className}`}>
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
            const m = item as DisplayMessage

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
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex items-center">
                        <span 
                          onClick={() => m.userId && router.push(`/user/${m.userId}`)}
                          className="text-sm font-medium text-gray-900 dark:text-white cursor-pointer hover:text-red-500 dark:hover:text-red-400 transition-colors"
                        >
                          {m.username}
                        </span>
                        <span className="ml-2 text-xs text-gray-500 dark:text-slate-400">
                          {new Date(m.timestamp).toLocaleTimeString('ru-RU', {
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </span>
                        {m.userId !== user?.id && !m.unsaved && (
                          <button
                            type="button"
                            aria-label={replyLabel(m.username)}
                            title={replyLabel(m.username)}
                            className="relative ml-1 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-gray-500 after:absolute after:-inset-1 hover:text-red-500 focus-visible:ring-2 focus-visible:ring-red-500 dark:text-slate-400"
                            onClick={() => {
                              setReplyError(false)
                              setDraft(current => ({ ...current, replyTo: { id: m.id, username: m.username, text: m.text } }))
                              inputRef.current?.focus()
                            }}
                          >
                            <Reply size={13} strokeWidth={1.6} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      {m.replyTo && <ReplyQuote message={m.replyTo} />}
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

      {emojiOpen && mode !== 'activities' && (
        <div
          ref={emojiPanelRef}
          role="dialog"
          aria-label={emojiLabel}
          tabIndex={-1}
          className="active-session-reactions-menu absolute bottom-16 right-2 z-50 overflow-hidden rounded-lg bg-white shadow-lg dark:bg-slate-800"
          style={{ width: 'min(276px, calc(100% - 16px))', height: 'min(360px, calc(100% - 72px))' }}
        >
          <EmojiPicker
            onEmojiClick={({ emoji }) => insertEmoji(emoji)}
            width="100%"
            height="100%"
            lazyLoadEmojis
            searchDisabled
            skinTonesDisabled
            previewConfig={{ showPreview: false }}
          />
        </div>
      )}

      {/* Input */}
      {mode !== 'activities' && <form noValidate onSubmit={onSubmit} className="p-4 border-t border-gray-200 dark:border-slate-700">
        {blocked && <p id={restrictionId} role="status" className="mb-2 text-xs">
          {restriction.duplicateText !== null
            ? (language === 'es' ? `Ya enviaste este mensaje. Cámbialo o vuelve a enviarlo a las ${retryTime}.` : `You already sent this message. Edit it or send it again at ${retryTime}.`)
            : (language === 'es' ? `Has enviado varios mensajes seguidos. Puedes enviar otro a las ${retryTime}.` : `You’re sending messages quickly. You can send another at ${retryTime}.`)}
        </p>}
        {languageError && <p role="alert" className="mb-2 text-xs">{language === 'es' ? 'El mensaje contiene lenguaje no permitido aquí.' : 'This message contains language that isn’t allowed here.'}</p>}
        {replyError && <p role="alert" className="mb-2 text-xs">{language === 'es' ? 'El mensaje original ya no está disponible.' : 'The original message is no longer available.'}</p>}
        {replyTo && (
          <div className="mb-2 flex items-center gap-2">
            <span className="sr-only" role="status">{replyLabel(replyTo.username)}</span>
            <ReplyQuote message={replyTo} />
            <button type="button" aria-label={cancelReplyLabel} title={cancelReplyLabel}
              className="flex h-7 w-7 items-center justify-center rounded focus-visible:ring-2 focus-visible:ring-red-500"
              onClick={() => {
                setDraft(current => ({ ...current, replyTo: null }))
                inputRef.current?.focus()
              }}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}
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
              ref={inputRef}
              value={input}
              onChange={(e) => onInputChange(e.target.value)}
              placeholder={copy.placeholder}
              aria-label={copy.placeholder}
              aria-describedby={blocked ? restrictionId : undefined}
              maxLength={1000}
              className="w-full bg-gray-50 dark:bg-slate-700 border border-gray-200 dark:border-slate-600 rounded-xl px-4 py-2 text-sm text-gray-900 dark:text-white placeholder:text-gray-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent pr-[72px]"
            />
            <button
              ref={emojiButtonRef}
              type="button"
              aria-label={emojiLabel}
              title={emojiLabel}
              aria-haspopup="dialog"
              aria-expanded={emojiOpen}
              onClick={() => setEmojiOpen(open => !open)}
              className="absolute right-9 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-gray-500 hover:text-red-500 focus-visible:ring-2 focus-visible:ring-red-500 dark:text-slate-400"
            >
              <Smile size={19} aria-hidden="true" />
            </button>
            <button 
              type="submit"
              aria-label={copy.send}
              disabled={sending || Boolean(blocked)}
              className="absolute right-2 top-1/2 transform -translate-y-1/2 text-gray-400 dark:text-slate-500 enabled:hover:text-red-500 dark:enabled:hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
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
