'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupportChatEntry, User } from '@/types'

const POLL_MS = 10_000

// The count from sign-in goes stale once replies are read; this outlives widget remounts.
const knownUnread = new Map<string, number>()

/** Makes no requests while the chat is closed. */
export function useSupportChat(user: User | null, token: string | null, open: boolean) {
  const userId = user?.id ?? ''
  const [entries, setEntries] = useState<SupportChatEntry[]>([])
  const [unread, setUnread] = useState(() => knownUnread.get(userId) ?? user?.supportUnread ?? 0)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  // Only the latest request may update the chat, so a slow poll cannot hide a message that was just sent.
  const request = useRef(0)

  const authorization = useCallback(() => {
    const authToken = token ?? localStorage.getItem('token')
    return { Authorization: authToken ? `Bearer ${authToken}` : '' }
  }, [token])

  const load = useCallback(async () => {
    const current = ++request.current
    try {
      const response = await fetch('/api/support', { headers: authorization(), cache: 'no-store' })
      if (!response.ok) throw new Error('Failed to load support chat')
      const data = (await response.json()) as { entries: SupportChatEntry[]; unread: number }
      if (current !== request.current) return
      setEntries(data.entries)
      setUnread(data.unread)
      setStatus('ready')
    } catch {
      // A failed background refresh keeps the conversation that is already on screen.
      if (current === request.current) setStatus((value) => (value === 'ready' ? value : 'error'))
    }
  }, [authorization])

  useEffect(() => { knownUnread.set(userId, unread) }, [userId, unread])

  useEffect(() => {
    if (!open) return
    const refresh = () => { if (document.visibilityState === 'visible') void load() }
    refresh()
    const timer = window.setInterval(refresh, POLL_MS)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [load, open])

  useEffect(() => () => { request.current++ }, [])

  useEffect(() => {
    // Until the replies have loaded, the count from sign-in has nothing on screen to match.
    if (!open || !unread || status !== 'ready') return
    const newest = entries.filter((entry) => entry.from === 'team').at(-1)
    if (!newest) return
    setUnread(0)
    // If this fails, the next poll reports the replies as unread and it is tried again.
    void fetch('/api/support', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authorization() },
      body: JSON.stringify({ readThrough: newest.createdAt }),
    }).catch(() => undefined)
  }, [open, unread, status, entries, authorization])

  const send = useCallback(async (message: string, sender: { name?: string; email?: string }) => {
    const response = await fetch('/api/support', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorization() },
      body: JSON.stringify({ subject: 'Website feedback', ...sender, message }),
    })
    if (!response.ok) throw new Error('Failed to send support message')
    const { id, createdAt } = (await response.json()) as { id: string; createdAt: string }
    request.current++
    setEntries((current) => [...current.filter((entry) => entry.id !== id), { id, createdAt, message, from: 'user' }])
  }, [authorization])

  const retry = useCallback(() => {
    setStatus('loading')
    void load()
  }, [load])

  return { entries, unread, status, send, retry }
}
