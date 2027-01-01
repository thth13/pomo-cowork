import type { Server } from 'socket.io'

const GAP_MS = 1500

/** Tells pages that a group session changed. The website owns the data, so the signal carries none. */
export function registerGroupSignals(io: Server) {
  let queued: NodeJS.Timeout | undefined
  io.on('connection', socket => {
    socket.on('groups-changed', () => {
      // Many people join and check in within the same seconds, so they share one signal.
      queued ??= setTimeout(() => {
        queued = undefined
        io.emit('groups-changed')
      }, GAP_MS)
    })
  })
}
