'use client'

import { type FormEvent, useEffect, useRef, useState } from 'react'
import { MessageCircle } from 'lucide-react'
import AuthModal from '@/components/AuthModal'
import { useI18n } from '@/components/I18nProvider'
import SupportConversation, { ChatSkeleton, useSupportConversation } from '@/components/SupportConversation'
import { feedbackCopy, supportCopy } from '@/lib/i18n/feedback'
import { useAuthStore } from '@/store/useAuthStore'

/** The feedback chat as a page of its own; visitors without an account write by email instead. */
export default function SupportPage() {
  const { user, isAuthenticated, isLoading } = useAuthStore()
  const { language } = useI18n()
  const copy = supportCopy[language]
  const registered = isAuthenticated && user && !user.isAnonymous

  return (
    <main className="support-page" lang={language} data-no-translate>
      <h1>{copy.title}</h1>
      <p className="support-intro">{copy.intro}</p>
      <section className="support-panel" aria-labelledby="support-panel-title">
        <header className="feedback-header">
          <div className="feedback-heading">
            <MessageCircle size={16} aria-hidden="true" />
            <h2 id="support-panel-title">{isLoading || registered ? copy.chat : copy.write}</h2>
          </div>
        </header>
        {isLoading
          ? <div className="feedback-log"><ChatSkeleton label={feedbackCopy[language].loading} /></div>
          : registered ? <Chat key={user.id} /> : <GuestForm />}
      </section>
    </main>
  )
}

function Chat() {
  const conversation = useSupportConversation(true)
  return <SupportConversation conversation={conversation} descriptionId="support-description" />
}

function GuestForm() {
  const { language } = useI18n()
  const copy = supportCopy[language]
  const common = feedbackCopy[language]
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [checked, setChecked] = useState(false)
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [authOpen, setAuthOpen] = useState(false)
  const emailRef = useRef<HTMLInputElement>(null)
  const messageRef = useRef<HTMLTextAreaElement>(null)
  const sentRef = useRef<HTMLParagraphElement>(null)
  // The same rule as the API.
  const emailInvalid = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const messageInvalid = !message.trim()

  useEffect(() => { if (sentTo) sentRef.current?.focus() }, [sentTo])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (sending) return
    setChecked(true)
    if (emailInvalid) return emailRef.current?.focus()
    if (messageInvalid) return messageRef.current?.focus()
    setSending(true)
    setFailed(false)
    try {
      const response = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: 'Support page', email: email.trim(), message: message.trim() }),
      })
      if (!response.ok) throw new Error('Failed to send support message')
      setSentTo(email.trim())
      setMessage('')
      setChecked(false)
    } catch {
      setFailed(true)
    } finally {
      setSending(false)
    }
  }

  if (sentTo) return (
    <div className="support-sent">
      <p ref={sentRef} tabIndex={-1} role="status">{copy.sent(sentTo)}</p>
      <button type="button" className="feedback-retry" onClick={() => setSentTo(null)}>{copy.another}</button>
    </div>
  )

  return <>
    <form onSubmit={handleSubmit} noValidate className="support-form" aria-busy={sending}>
      <p>
        {copy.guest}{' '}
        <button type="button" className="feedback-retry" onClick={() => setAuthOpen(true)}>{copy.logIn}</button> {copy.logInHint}
      </p>
      <div className="support-field">
        <label htmlFor="support-email">{copy.email}</label>
        <input id="support-email" ref={emailRef} type="email" autoComplete="email" className="feedback-input" value={email}
          onChange={(event) => setEmail(event.target.value)} readOnly={sending} required
          aria-invalid={checked && emailInvalid} aria-describedby={checked && emailInvalid ? 'support-email-error' : undefined} />
        {checked && emailInvalid && <p id="support-email-error" className="support-field-error">{copy.emailError}</p>}
      </div>
      <div className="support-field">
        <label htmlFor="support-message">{copy.message}</label>
        <textarea id="support-message" ref={messageRef} className="feedback-input" value={message} maxLength={4000}
          onChange={(event) => setMessage(event.target.value)} readOnly={sending} required
          aria-invalid={checked && messageInvalid} aria-describedby={checked && messageInvalid ? 'support-message-error' : undefined} />
        {checked && messageInvalid && <p id="support-message-error" className="support-field-error">{copy.messageError}</p>}
      </div>
      {failed && <p role="alert" className="feedback-status feedback-error">{common.error}</p>}
      <button type="submit" className="support-submit" disabled={sending}>{sending ? common.sending : common.send}</button>
    </form>
    {authOpen && <AuthModal isOpen onClose={() => setAuthOpen(false)} />}
  </>
}
