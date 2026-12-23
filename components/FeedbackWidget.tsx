'use client'

import { FormEvent, KeyboardEvent, ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { MessageCircle, Send, X } from 'lucide-react'
import { useI18n } from '@/components/I18nProvider'
import { feedbackCopy } from '@/lib/i18n/feedback'
import { useAuthStore } from '@/store/useAuthStore'
import { useHomeTimerScene } from '@/hooks/useHomeTimerScene'
import { useSupportChat } from '@/hooks/useSupportChat'

const SEEN_KEY = 'feedback_widget_seen'
const PROMPT_ANIM_MS = 300

export default function FeedbackWidget() {
  const { user, isAuthenticated, isLoading } = useAuthStore()
  const scene = useHomeTimerScene()
  const pathname = usePathname()

  if (pathname === '/purchase' || scene || isLoading || !isAuthenticated || !user || user.isAnonymous) return null

  return <FeedbackWidgetContent key={user.id} />
}

function FeedbackWidgetContent() {
  const { user, token } = useAuthStore()
  const { language } = useI18n()
  const copy = feedbackCopy[language]
  const [open, setOpen] = useState(false)
  const [showPrompt, setShowPrompt] = useState(false)
  const [promptMounted, setPromptMounted] = useState(false)
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const widgetRef = useRef<HTMLDivElement | null>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const { entries, unread, status, send, retry } = useSupportChat(user, token, open)
  const lastEntryId = entries.at(-1)?.id

  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      if (localStorage.getItem(SEEN_KEY)) return
    } catch {
      // Feedback remains available when storage is blocked.
    }
    setPromptMounted(true)
    requestAnimationFrame(() => setShowPrompt(true))
    const timer = window.setTimeout(() => {
      setShowPrompt(false)
      try { localStorage.setItem(SEEN_KEY, '1') } catch { /* Optional prompt preference. */ }
    }, 20000)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (!showPrompt && promptMounted) {
      const timer = window.setTimeout(() => {
        setPromptMounted(false)
      }, PROMPT_ANIM_MS)
      return () => window.clearTimeout(timer)
    }
    return undefined
  }, [showPrompt, promptMounted])

  const canSubmit = message.trim().length > 0

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!canSubmit || loading) return

    setLoading(true)
    setError(null)

    try {
      await send(message.trim(), { name: user?.username, email: user?.email })
      setMessage('')
    } catch {
      setError(copy.error)
    } finally {
      setLoading(false)
    }
  }

  const handleInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    event.currentTarget.form?.requestSubmit()
  }

  const formatTime = (value: string) => {
    const date = new Date(value)
    const today = date.toDateString() === new Date().toDateString()
    return new Intl.DateTimeFormat(language, today
      ? { hour: '2-digit', minute: '2-digit' }
      : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date)
  }

  const handleOpen = () => {
    setOpen(true)
    setError(null)
    if (typeof window !== 'undefined') {
      try { localStorage.setItem(SEEN_KEY, '1') } catch { /* Optional prompt preference. */ }
    }
    setShowPrompt(false)
  }

  const handleClose = useCallback(() => {
    if (widgetRef.current?.contains(document.activeElement)) {
      triggerRef.current?.focus({ preventScroll: true })
    }
    setOpen(false)
  }, [])

  useEffect(() => {
    if (open) inputRef.current?.focus({ preventScroll: true })
  }, [open])

  useEffect(() => {
    if (open && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [open, lastEntryId])

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null
      if (!target || !widgetRef.current) return
      if (!widgetRef.current.contains(target)) {
        handleClose()
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('touchstart', handlePointerDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('touchstart', handlePointerDown)
    }
  }, [open, handleClose])

  return (
    <div ref={widgetRef} className="feedback-widget fixed bottom-6 right-6 z-50 flex items-end justify-end"
      lang={language} data-no-translate
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.stopPropagation()
          handleClose()
        }
      }}>
      <div className="relative">
        {promptMounted && !open && (
          <div className={`feedback-prompt ${showPrompt ? 'feedback-prompt-visible' : ''}`}>
            {copy.prompt}
          </div>
        )}
        {open && (
          <section id="feedback-panel" role="dialog" aria-labelledby="feedback-title"
            aria-describedby="feedback-description" className="feedback-panel feedback-pop">
            <header className="feedback-header">
              <div className="feedback-heading">
                <MessageCircle size={16} aria-hidden="true" />
                <h2 id="feedback-title">{copy.title}</h2>
              </div>
              <button type="button" onClick={handleClose} className="feedback-close" aria-label={copy.close}>
                <X size={18} aria-hidden="true" />
              </button>
            </header>
            <div ref={logRef} className="feedback-log" role="log" aria-label={copy.conversation} tabIndex={0}>
              <TeamMessage><p id="feedback-description">{copy.description}</p></TeamMessage>
              {status === 'loading' && <ChatSkeleton label={copy.loading} />}
              {status === 'error' && <div className="feedback-note" role="alert">
                {copy.loadError} <button type="button" className="feedback-retry" onClick={retry}>{copy.retry}</button>
              </div>}
              {entries.map((entry) => {
                const content = <>
                  <p dir="auto">{entry.message}</p>
                  <time dateTime={entry.createdAt}>{formatTime(entry.createdAt)}</time>
                </>
                return entry.from === 'team'
                  ? <TeamMessage key={entry.id}>{content}</TeamMessage>
                  : <div key={entry.id} className="feedback-bubble feedback-bubble-user">
                    <span className="sr-only">{copy.you}: </span>{content}
                  </div>
              })}
            </div>
            <form onSubmit={handleSubmit} noValidate className="feedback-form" aria-busy={loading}>
              {error && <p id="feedback-error" role="alert" className="feedback-status feedback-error">{error}</p>}
              <div className="feedback-composer">
                <label htmlFor="feedback-message" className="sr-only">{copy.label}</label>
                <textarea id="feedback-message" ref={inputRef} value={message} rows={2}
                  onChange={(event) => {
                    setMessage(event.target.value)
                    if (error) setError(null)
                  }}
                  onKeyDown={handleInputKeyDown}
                  className="feedback-input" placeholder={copy.placeholder}
                  maxLength={4000} required readOnly={loading}
                  aria-describedby={error ? 'feedback-error' : 'feedback-description'} />
                <button type="submit" disabled={!canSubmit || loading} className="feedback-send"
                  aria-label={loading ? copy.sending : copy.send} title={copy.send}>
                  <Send size={16} aria-hidden="true" />
                </button>
              </div>
            </form>
          </section>
        )}
        <button ref={triggerRef} type="button" onClick={open ? handleClose : handleOpen}
          className="feedback-trigger" aria-label={open ? copy.close : unread ? `${copy.open} · ${copy.unread(unread)}` : copy.open}
          aria-expanded={open} aria-controls={open ? 'feedback-panel' : undefined}
          aria-haspopup="dialog" title={open ? copy.close : copy.open}>
          {open ? <X size={21} aria-hidden="true" /> : <MessageCircle size={21} aria-hidden="true" />}
          {!open && unread > 0 && <span className="menu-unread-badge" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
        </button>
      </div>
    </div>
  )
}

/** Mirrors the bubbles that replace it: a message, a reply and another message. */
function ChatSkeleton({ label }: { label: string }) {
  return <>
    <span className="sr-only" role="status">{label}</span>
    <div className="feedback-bubble feedback-bubble-user feedback-skeleton" aria-hidden="true">
      <span style={{ width: 170 }} /><span style={{ width: 110 }} /><span className="feedback-skeleton-time" />
    </div>
    <div className="feedback-team feedback-skeleton" aria-hidden="true">
      <span className="feedback-skeleton-avatar" />
      <div className="feedback-team-body">
        <span className="feedback-skeleton-author" />
        <div className="feedback-bubble feedback-bubble-team">
          <span style={{ width: 180 }} /><span style={{ width: 130 }} /><span className="feedback-skeleton-time" />
        </div>
      </div>
    </div>
    <div className="feedback-bubble feedback-bubble-user feedback-skeleton" aria-hidden="true">
      <span style={{ width: 120 }} /><span className="feedback-skeleton-time" />
    </div>
  </>
}

function TeamMessage({ children }: { children: ReactNode }) {
  return <div className="feedback-team">
    <Image src="/icons/favicon-192.png" alt="" width={32} height={32} className="feedback-avatar" />
    <div className="feedback-team-body">
      <p className="feedback-author">Pomo</p>
      <div className="feedback-bubble feedback-bubble-team">{children}</div>
    </div>
  </div>
}
