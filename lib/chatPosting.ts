export function normalizeChatText(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[\u200b\u2060\ufeff]/g, '').replace(/\s+/g, ' ').trim()
}

export const CHAT_WINDOW_MS = 60_000
export const CHAT_MINUTE_LIMIT = 15
const BURST_WINDOW_MS = 10_000
const BURST_LIMIT = 3

// Messages are ordered newest first and include only this author's last minute.
export function getChatRestriction(recent: { text: string; createdAt: Date }[], text: string, now: number) {
  const burst = recent[BURST_LIMIT - 1]
  const minute = recent[CHAT_MINUTE_LIMIT - 1]
  const nextSend = Math.max(
    burst ? burst.createdAt.getTime() + BURST_WINDOW_MS : 0,
    minute ? minute.createdAt.getTime() + CHAT_WINDOW_MS : 0,
  )
  if (nextSend > now) {
    return { error: 'chat_rate_limited' as const, retryAfter: Math.ceil((nextSend - now) / 1000) }
  }

  const normalized = normalizeChatText(text)
  const duplicate = recent.find(message => normalizeChatText(message.text) === normalized)
  if (duplicate) {
    const remaining = duplicate.createdAt.getTime() + CHAT_WINDOW_MS - now
    if (remaining > 0) return { error: 'chat_duplicate' as const, retryAfter: Math.ceil(remaining / 1000) }
  }
  return null
}
