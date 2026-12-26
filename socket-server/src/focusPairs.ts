import axios from 'axios'
import type { Server } from 'socket.io'

type Pair = { start: number; end: number }

const MIN_GAP_MS = 1000
const SAFETY_MS = 60_000

/**
 * Sends everyone the public list of pairs focusing together.
 * The website owns pairs, so clients can only ask for a fresh read, never supply one.
 */
export function registerFocusPairs(io: Server, api: string) {
  let latest: { pairs: Pair[]; offset: number } | null = null
  let known = ''
  let lastRun = 0
  let running = false
  let again = false
  let queued: NodeJS.Timeout | undefined
  let phaseEnd: NodeJS.Timeout | undefined

  // The offset keeps the website's clock, whenever the list is sent.
  const message = () => latest && { pairs: latest.pairs, serverNow: Date.now() + latest.offset }

  async function load() {
    running = true
    lastRun = Date.now()
    try {
      // A unique address skips the CDN copy that browsers share.
      const { data } = await axios.get<{ pairs: Pair[]; serverNow: number }>(`${api}/api/friends/active`, {
        params: { fresh: lastRun }, timeout: 5000,
      })
      if (!Array.isArray(data.pairs)) throw new Error('Unexpected response')
      const next = data.pairs.map(pair => JSON.stringify(pair)).sort().join()
      const changed = !latest || next !== known
      latest = { pairs: data.pairs, offset: data.serverNow - Date.now() }
      known = next
      if (changed) io.emit('pairs-update', message())

      clearTimeout(phaseEnd)
      const end = Math.min(...data.pairs.map(pair => pair.end))
      // The website starts the next phase once a participant's page has reported in.
      if (Number.isFinite(end)) phaseEnd = setTimeout(refresh, Math.max(0, end - data.serverNow) + 1500)
    } catch (error) {
      console.error('Failed to load focus pairs:', error instanceof Error ? error.message : error)
      // Without a list, clients go back to asking the website themselves.
      if (latest) io.emit('pairs-update', null)
      latest = null
    }
    running = false
    if (again) {
      again = false
      refresh()
    }
  }

  // Bursts of changes share one read, and a change during a read causes another.
  function refresh() {
    if (running) {
      again = true
      return
    }
    if (queued) return
    const wait = lastRun + MIN_GAP_MS - Date.now()
    if (wait <= 0) {
      void load()
      return
    }
    queued = setTimeout(() => {
      queued = undefined
      refresh()
    }, wait)
  }

  io.on('connection', socket => {
    if (latest) socket.emit('pairs-update', message())
    // Nothing is read while nobody is connected, so the first visitor may find an old list.
    if (!latest || Date.now() - lastRun > SAFETY_MS) refresh()
    socket.on('pairs-changed', refresh)
  })

  setInterval(() => {
    if (io.sockets.sockets.size) refresh()
  }, SAFETY_MS)

  return refresh
}
