'use client'

import { FormEvent, useState } from 'react'
import type { SupportMessageEntry, SupportReplyEntry } from '@/types'

const date = (value: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kyiv', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))

export default function AdminSupportReplies({ entry, onReplied }: {
  entry: SupportMessageEntry
  onReplied: (reply: SupportReplyEntry) => void
}) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const fieldId = `support-reply-${entry.id}`
  const canReply = Boolean(entry.user && !entry.user.isAnonymous)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const message = text.trim()
    if (!message || sending) return
    setSending(true)
    setError('')
    try {
      const token = localStorage.getItem('token')
      const response = await fetch('/api/admin/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: token ? `Bearer ${token}` : '' },
        body: JSON.stringify({ messageId: entry.id, message }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data) throw new Error(data?.error || 'Could not send the reply. Please retry.')
      onReplied(data as SupportReplyEntry)
      setText('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the reply. Please retry.')
    } finally {
      setSending(false)
    }
  }

  return <div className="mt-4 space-y-3">
    {entry.replies.map(reply => <div key={reply.id} className={`admin-support-reply${reply.fromTeam ? '' : ' admin-support-reply-user'}`}>
      <p className="whitespace-pre-wrap break-words" dir="auto">{reply.message}</p>
      <p className="admin-data-note">{reply.fromTeam ? 'Your team' : entry.user?.username ?? 'User'} · {date(reply.createdAt)}{reply.fromTeam && (reply.readAt ? ' · Read' : ' · Not read yet')}</p>
    </div>)}
    {canReply ? <form onSubmit={submit} className="space-y-2" aria-busy={sending}>
      <label htmlFor={fieldId} className="sr-only">Reply to {entry.user?.username}</label>
      <textarea id={fieldId} className="admin-support-input" value={text} rows={2} maxLength={4000} readOnly={sending}
        placeholder="Write a reply…" aria-describedby={error ? `${fieldId}-error` : undefined}
        onChange={event => { setText(event.target.value); if (error) setError('') }} />
      {error && <p id={`${fieldId}-error`} role="alert" className="admin-data-error">{error}</p>}
      <button type="submit" className="community-button" disabled={!text.trim() || sending}>{sending ? 'Sending…' : 'Send reply'}</button>
    </form> : <p className="admin-data-note">
      Sent without a registered account, so a reply cannot be shown in the site chat.{' '}
      {entry.email?.trim() && <a className="underline" href={`mailto:${entry.email.trim()}`}>Reply by email</a>}
    </p>}
  </div>
}
