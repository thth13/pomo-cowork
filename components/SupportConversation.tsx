'use client'

import { type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import Image from 'next/image'
import { Send } from 'lucide-react'
import { useI18n } from '@/components/I18nProvider'
import { useSupportChat } from '@/hooks/useSupportChat'
import { feedbackCopy } from '@/lib/i18n/feedback'
import { useAuthStore } from '@/store/useAuthStore'

/** Chat and draft in one place, so a surface can unmount the conversation without losing either. */
export function useSupportConversation(open: boolean) {
  const { user, token } = useAuthStore()
  const { language } = useI18n()
  const chat = useSupportChat(user, token, open)
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (!message.trim() || sending) return
    setSending(true)
    setError(null)
    try {
      await chat.send(message.trim(), { name: user?.username, email: user?.email })
      setMessage('')
    } catch {
      setError(feedbackCopy[language].error)
    } finally {
      setSending(false)
    }
  }

  return { ...chat, message, setMessage, sending, error, setError, submit }
}

/** Enter sends and Shift+Enter adds a line, without interrupting text composition. */
export function submitOnEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
  event.preventDefault()
  event.currentTarget.form?.requestSubmit()
}

interface SupportConversationProps {
  conversation: ReturnType<typeof useSupportConversation>
  descriptionId: string
  focusOnMount?: boolean
}

/** The signed-in user's messages and the team's replies, with the composer below. */
export default function SupportConversation({ conversation, descriptionId, focusOnMount = false }: SupportConversationProps) {
  const { entries, status, retry, message, setMessage, sending, error, setError, submit } = conversation
  const { language } = useI18n()
  const copy = feedbackCopy[language]
  const id = useId()
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const lastEntryId = entries.at(-1)?.id
  const canSubmit = message.trim().length > 0

  useEffect(() => {
    if (focusOnMount) inputRef.current?.focus({ preventScroll: true })
  }, [focusOnMount])

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [lastEntryId])

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void submit()
  }

  const formatTime = (value: string) => {
    const date = new Date(value)
    const today = date.toDateString() === new Date().toDateString()
    return new Intl.DateTimeFormat(language, today
      ? { hour: '2-digit', minute: '2-digit' }
      : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date)
  }

  return <>
    <div ref={logRef} className="feedback-log" role="log" aria-label={copy.conversation} tabIndex={0}>
      <TeamMessage><p id={descriptionId}>{copy.description}</p></TeamMessage>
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
    <form onSubmit={handleSubmit} noValidate className="feedback-form" aria-busy={sending}>
      {error && <p id={`${id}-error`} role="alert" className="feedback-status feedback-error">{error}</p>}
      <div className="feedback-composer">
        <label htmlFor={`${id}-message`} className="sr-only">{copy.label}</label>
        <textarea id={`${id}-message`} ref={inputRef} value={message} rows={2}
          onChange={(event) => {
            setMessage(event.target.value)
            if (error) setError(null)
          }}
          onKeyDown={submitOnEnter}
          className="feedback-input" placeholder={copy.placeholder}
          maxLength={4000} required readOnly={sending}
          aria-describedby={error ? `${id}-error` : descriptionId} />
        <button type="submit" disabled={!canSubmit || sending} className="feedback-send"
          aria-label={sending ? copy.sending : copy.send} title={copy.send}>
          <Send size={16} aria-hidden="true" />
        </button>
      </div>
    </form>
  </>
}

/** Mirrors the bubbles that replace it: a message, a reply and another message. */
export function ChatSkeleton({ label }: { label: string }) {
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

export function TeamMessage({ children }: { children: ReactNode }) {
  return <div className="feedback-team">
    <Image src="/icons/favicon-192.png" alt="" width={32} height={32} className="feedback-avatar" />
    <div className="feedback-team-body">
      <p className="feedback-author">Pomo</p>
      <div className="feedback-bubble feedback-bubble-team">{children}</div>
    </div>
  </div>
}
