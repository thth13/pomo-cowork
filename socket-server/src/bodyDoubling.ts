import { createHmac, randomBytes } from 'crypto'
import type { Server } from 'socket.io'

const DEFAULT_SETTINGS = { focus: 25, shortBreak: 5, longBreak: 15, longBreakAfter: 4 }
type Setting = keyof typeof DEFAULT_SETTINGS
type Phase = Exclude<Setting, 'longBreakAfter'>
const SETTING_MAX: Record<Setting, number> = { focus: 120, shortBreak: 30, longBreak: 60, longBreakAfter: 10 }
const RECONNECT_MS = 90_000
const token = () => randomBytes(24).toString('hex')

type Seat = {
  name: string
  connection: string
  key: string
  socketId?: string
  grace?: NodeJS.Timeout
  video: boolean
  audio: boolean
}
type Room = {
  id: string
  seats: Seat[]
  readySeats: Set<Seat>
  readinessVersion: number
  settings: typeof DEFAULT_SETTINGS
  phase: Phase
  focusRounds: number
  endsAt: number | null
  pausedRemainingMs: number | null
  phaseTimeout?: NodeJS.Timeout
  measured: boolean
}

export function iceServers() {
  const servers: { urls: string | string[]; username?: string; credential?: string }[] = [
    { urls: process.env.VIDEO_STUN_URL || 'stun:stun.l.google.com:19302' },
  ]
  const urls = process.env.VIDEO_TURN_URLS?.split(',').map(url => url.trim()).filter(Boolean)
  const secret = process.env.VIDEO_TURN_SECRET
  if (urls?.length && secret) {
    const username = Math.floor(Date.now() / 1000 + 3600) + ':' + randomBytes(8).toString('hex')
    servers.push({ urls, username, credential: createHmac('sha1', secret).update(username).digest('base64') })
  }
  return servers
}

export function registerBodyDoubling(io: Server) {
  const video = io.of('/body-doubling')
  const rooms = new Map<string, Room>()

  function linkId(a: Seat, b: Seat) {
    return [a.connection, b.connection].sort().join(':')
  }

  function publish(room: Room) {
    const online = room.seats.filter(person => person.socketId)
    for (const self of online) {
      video.to(self.socketId!).emit('state', {
        name: self.name, settings: room.settings, phase: room.phase, focusRounds: room.focusRounds, endsAt: room.endsAt,
        pausedRemainingMs: room.pausedRemainingMs, now: Date.now(),
        ready: room.readySeats.has(self), readinessVersion: room.readinessVersion,
        members: online.filter(person => person !== self).map(person => ({
          name: person.name, audio: person.audio, video: person.video,
          ready: room.readySeats.has(person),
          callId: linkId(self, person), offerer: self.connection < person.connection,
        })),
      })
    }
  }

  function resetReadiness(room: Room) {
    room.readySeats.clear()
    room.readinessVersion++
  }

  function startCountdown(room: Room, durationMs: number, now: number) {
    room.endsAt = now + durationMs
    room.pausedRemainingMs = null
    clearTimeout(room.phaseTimeout)
    room.phaseTimeout = setTimeout(() => {
      if (room.phase === 'focus') {
        if (!room.measured && room.seats.filter(person => person.socketId).length >= 2) {
          console.info('body_doubling.first_paired_round_completed')
          room.measured = true
        }
        room.focusRounds++
        room.phase = room.focusRounds >= room.settings.longBreakAfter ? 'longBreak' : 'shortBreak'
        startCountdown(room, room.settings[room.phase] * 60_000, Date.now())
      } else {
        if (room.phase === 'longBreak') room.focusRounds = 0
        room.phase = 'focus'
        room.endsAt = null
        resetReadiness(room)
        publish(room)
      }
    }, durationMs)
    publish(room)
  }

  function remove(room: Room, seat: Seat) {
    clearTimeout(seat.grace)
    if (seat.socketId) resetReadiness(room)
    room.seats = room.seats.filter(person => person !== seat)
    if (room.seats.length) publish(room)
    else {
      clearTimeout(room.phaseTimeout)
      rooms.delete(room.id)
    }
  }

  video.on('connection', socket => {
    let room: Room | undefined
    let seat: Seat | undefined
    socket.on('preview', (id: unknown) => {
      const found = typeof id === 'string' && rooms.get(id)
      socket.emit('preview', !found ? { error: 'This invitation has expired.' } : {
        hostName: found.seats[0].name,
      })
    })

    socket.on('enter', data => {
      if (room || !data || typeof data.name !== 'string') return
      const name = data.name.trim().slice(0, 40)
      if (!name) return
      let found: Room | undefined
      let member: Seat | undefined
      if (data.id === null) {
        found = {
          id: token(), seats: [], readySeats: new Set(), readinessVersion: 0,
          settings: { ...DEFAULT_SETTINGS }, phase: 'focus', focusRounds: 0,
          endsAt: null, pausedRemainingMs: null, measured: false,
        }
        rooms.set(found.id, found)
        console.info('body_doubling.room_created')
      } else {
        found = rooms.get(data.id)
        if (!found) return socket.emit('denied', 'This invitation has expired.')
        member = found.seats.find(person => person.key === data.key)
        // A refresh can reconnect before the old transport times out. Only the
        // private seat key may replace that transport. The invitation is separate.
        if (member?.socketId) {
          const previous = video.sockets.get(member.socketId)
          previous?.emit('closed', 'Your place is open in another tab.')
          previous?.disconnect()
        }
      }
      if (!member) {
        member = { connection: token(), name, key: token(), audio: false, video: false }
        found.seats.push(member)
        if (found.seats.length === 2) console.info('body_doubling.partner_joined')
      }
      room = found
      seat = member
      clearTimeout(seat.grace)
      seat.socketId = socket.id
      resetReadiness(room)
      socket.emit('entered', { id: room.id, key: seat.key, name: seat.name })
      seat.connection = token()
      socket.emit('ice', iceServers())
      publish(room)
    })

    socket.on('media', data => {
      if (!room || !seat || !rooms.has(room.id) || !data) return
      seat.video = data.video === true
      seat.audio = data.audio === true
      publish(room)
    })
    socket.on('signal', data => {
      if (!room || !seat || !data || seat.socketId !== socket.id) return
      const sender = seat
      const other = room.seats.find(person => person !== sender && person.socketId && linkId(sender, person) === data.callId)
      if (other?.socketId) video.to(other.socketId).emit('signal', {
        callId: data.callId, description: data.description, candidate: data.candidate,
      })
    })
    socket.on('retry-call', () => {
      if (!room || !seat || seat.socketId !== socket.id) return
      seat.connection = token()
      socket.emit('ice', iceServers())
      publish(room)
    })
    socket.on('set-ready', (ready: unknown, version: unknown) => {
      const now = Date.now()
      if (!room || !seat || seat.socketId !== socket.id || typeof ready !== 'boolean' ||
        version !== room.readinessVersion || room.pausedRemainingMs !== null || room.endsAt !== null) return
      const online = room.seats.filter(person => person.socketId)
      if (online.length < 2) return
      const { readySeats } = room
      if (ready) readySeats.add(seat)
      else readySeats.delete(seat)
      if (online.every(person => readySeats.has(person))) {
        resetReadiness(room)
        startCountdown(room, room.settings.focus * 60_000, now)
      } else {
        publish(room)
      }
    })
    socket.on('pause', () => {
      if (!room || seat?.socketId !== socket.id || room.endsAt === null) return
      const remainingMs = room.endsAt - Date.now()
      if (remainingMs <= 0) return
      room.pausedRemainingMs = remainingMs
      room.endsAt = null
      clearTimeout(room.phaseTimeout)
      publish(room)
    })
    socket.on('resume', () => {
      if (!room || seat?.socketId !== socket.id || room.pausedRemainingMs === null ||
        room.seats.filter(person => person.socketId).length < 2) return
      startCountdown(room, room.pausedRemainingMs, Date.now())
    })
    socket.on('timer-setting', (key: unknown, value: unknown) => {
      if (!room || seat?.socketId !== socket.id) return
      if (key !== 'focus' && key !== 'shortBreak' && key !== 'longBreak' && key !== 'longBreakAfter') return
      const active = room.endsAt !== null || room.pausedRemainingMs !== null
      if (active && key === room.phase) return
      if (typeof value !== 'number' || !Number.isInteger(value) || value < (key === 'longBreakAfter' ? 2 : 1) ||
        value > SETTING_MAX[key] || value === room.settings[key]) return
      room.settings[key] = value
      if (!active) resetReadiness(room)
      publish(room)
    })
    socket.on('leave', () => {
      if (!room || !seat) return
      remove(room, seat)
      room = undefined
      seat = undefined
      socket.emit('closed', 'You left the session.')
    })
    socket.on('disconnect', () => {
      if (!room || !seat || !rooms.has(room.id)) return
      seat.socketId = undefined
      resetReadiness(room)
      seat.video = false
      seat.audio = false
      const active = room
      const absent = seat
      seat.grace = setTimeout(() => remove(active, absent), RECONNECT_MS)
      publish(room)
    })
  })
}
