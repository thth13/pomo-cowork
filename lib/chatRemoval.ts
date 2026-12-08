export async function notifyChatRemoval(messageIds: string[]) {
  if (!messageIds.length) return

  try {
    const endpoint = new URL('/chat/remove', process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000')
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: messageIds }),
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) throw new Error(`Socket server returned ${response.status}`)
  } catch (error) {
    console.error('Failed to notify chat removal', error)
  }
}
