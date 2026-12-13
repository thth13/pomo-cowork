import { randomUUID } from 'crypto'
import axios from 'axios'
import type { Server, Socket } from 'socket.io'
import { iceServers } from './bodyDoubling'

type Seat = { socket: Socket; camera: boolean; callId?: string }

// This namespace never trusts the public presence ID or a client-supplied peer.
export function registerFocusVideo(io: Server, api: string) {
  const video = io.of('/focus-friends')
  const seats = new Map<string, Seat>()
  video.use(async (socket, next) => {
    const { token, id } = socket.handshake.auth
    if (typeof token !== 'string' || typeof id !== 'string' || !id || id.length > 150) return next(new Error('Invalid session'))
    try {
      const { data } = await axios.get<{ userId: string; partner: string }>(api + '/api/friends', {
        params: { video: id }, headers: { Authorization: 'Bearer ' + token }, timeout: 5000,
      })
      if (!data.userId || !data.partner) throw new Error()
      socket.data.self = id + ':' + data.userId
      socket.data.other = id + ':' + data.partner
      next()
    } catch {
      next(new Error('Session unavailable'))
    }
  })

  video.on('connection', socket => {
    const { self, other } = socket.data
    const seat: Seat = { socket, camera: false }
    seats.get(self)?.socket.disconnect()
    seats.set(self, seat)
    function publish() {
      const partner = seats.get(other)
      const callId = partner?.camera && seat.camera ? randomUUID() : undefined
      seat.callId = callId
      socket.emit('peer', { callId, camera: !!partner?.camera, host: true, servers: callId && iceServers() })
      if (!partner) return
      partner.callId = callId
      partner.socket.emit('peer', { callId, camera: seat.camera, host: false, servers: callId && iceServers() })
    }
    publish()
    socket.on('camera', enabled => {
      if (typeof enabled !== 'boolean' || seat.camera === enabled) return
      seat.camera = enabled
      publish()
    })
    socket.on('signal', signal => {
      const partner = seats.get(other)
      if (!partner || !seat.callId || seat.callId !== signal?.callId || partner.callId !== seat.callId) return
      partner.socket.emit('signal', { callId: seat.callId, description: signal.description, candidate: signal.candidate })
    })
    socket.on('disconnect', () => {
      if (seats.get(self) !== seat) return
      seats.delete(self)
      const partner = seats.get(other)
      if (partner) {
        partner.callId = undefined
        partner.socket.emit('peer', { camera: false })
      }
    })
  })
}
