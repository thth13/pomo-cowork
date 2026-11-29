'use client'

import { useEffect, useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { useSocket } from '@/hooks/useSocket'
import { useAuthStore } from '@/store/useAuthStore'
import { useConnectionStore } from '@/store/useConnectionStore'
import { useRoomStore } from '@/store/useRoomStore'
import type { ChatMessage } from '@/types'
import { useI18n } from './I18nProvider'
import ParticipantName from './ParticipantName'

export default function LatestChatPreview({ onOpen }: { onOpen: () => void }) {
  const roomId = useRoomStore(state => state.currentRoomId)
  const token = useAuthStore(state => state.token)
  const connected = useConnectionStore(state => state.isConnected)
  const { onChatMessage, offChatMessage, onChatRemove, offChatRemove } = useSocket()
  const { t, language } = useI18n()
  const [latest, setLatest] = useState<{ message: ChatMessage; token: typeof token } | null>(null)

  useEffect(() => {
    let controller: AbortController
    const query = new URLSearchParams({ mode: 'messages', take: '1' })
    if (roomId) query.set('roomId', roomId)

    async function refresh() {
      controller?.abort()
      const request = new AbortController()
      controller = request
      try {
        const response = await fetch(`/api/chat/messages?${query}`, {
          signal: request.signal,
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        })
        const data = response.ok ? await response.json() as { items: ChatMessage[] } : null
        const message = data?.items[0]
        if (!request.signal.aborted) setLatest(message ? { message, token } : null)
      } catch {
        if (!request.signal.aborted) setLatest(null)
      }
    }
    function onMessage(message: Pick<ChatMessage, 'type' | 'roomId'>) {
      if (message.type !== 'system' && (message.roomId ?? null) === roomId) void refresh()
    }
    function onSaved(event: Event) {
      onMessage((event as CustomEvent<ChatMessage>).detail)
    }
    void refresh()
    onChatMessage(onMessage)
    onChatRemove(refresh)
    window.addEventListener('pomo:chat-saved', onSaved)
    return () => {
      controller.abort()
      offChatMessage(onMessage)
      offChatRemove(refresh)
      window.removeEventListener('pomo:chat-saved', onSaved)
    }
  }, [roomId, token, connected, onChatMessage, offChatMessage, onChatRemove, offChatRemove])

  if (!latest || latest.token !== token || (latest.message.roomId ?? null) !== roomId) return null
  const { message } = latest
  return (
    <button type="button" className="working-chat-preview" onClick={onOpen}
      aria-haspopup="dialog" aria-controls="workspace-chat">
      <MessageCircle size={15} aria-hidden="true" />
      <span className="sr-only">{language === 'es' ? 'Abrir chat.' : 'Open chat.'} </span>
      <span className="working-chat-excerpt" dir="auto">
        <strong><bdi><ParticipantName username={message.username} guestLabel={t.activeSessions.guest} /></bdi></strong>{' · '}{message.text}
      </span>
    </button>
  )
}
