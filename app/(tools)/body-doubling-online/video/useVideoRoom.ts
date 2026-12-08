'use client'

import { useEffect, useRef, useState } from 'react'
import { io, type Socket } from 'socket.io-client'
import { FocusPeer, type MediaKind, type Signal } from './peer'

type Admission = { id: string; key: string; name: string }
type Preview = { hostName?: string; error?: string }
export type Phase = 'focus' | 'shortBreak' | 'longBreak'
export type TimerSetting = Phase | 'longBreakAfter'

export type VideoRoomSnapshot = {
  name: string
  ready: boolean
  readinessVersion: number
  members: { name: string; offerer: boolean; video: boolean; audio: boolean; callId: string; ready: boolean }[]
  phase: Phase
  settings: Record<TimerSetting, number>
  focusRounds: number
  endsAt: number | null
  pausedRemainingMs: number | null
  now: number
}

const storageKey = (id: string) => 'pomo:body-doubling:' + id

export default function useVideoRoom() {
  const socket = useRef<Socket | null>(null)
  const peers = useRef(new Map<string, FocusPeer>())
  const admission = useRef<Admission | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const generation = useRef(0)
  const [local, setLocal] = useState<MediaStream | null>(null)
  const [remote, setRemote] = useState<Record<string, MediaStream>>({})
  const [state, setState] = useState<VideoRoomSnapshot | null>(null)
  const [invite, setInvite] = useState('')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [online, setOnline] = useState(false)
  const [connectionIssue, setConnectionIssue] = useState(false)
  const [entering, setEntering] = useState(false)
  const [ended, setEnded] = useState('')
  const [callError, setCallError] = useState(false)
  const [mediaError, setMediaError] = useState('')
  const [busy, setBusy] = useState(false)
  const [deadline, setDeadline] = useState<number | null>(null)

  useEffect(() => {
    let id = window.location.hash.slice(1)
    setInvite(id)
    if (id && !/^[a-f0-9]{48}$/.test(id)) {
      setEnded('This invitation is invalid.')
      return
    }
    if (id) {
      try {
        const saved = JSON.parse(sessionStorage.getItem(storageKey(id)) || 'null')
        if (saved?.id === id && typeof saved.key === 'string' && typeof saved.name === 'string') admission.current = saved
      } catch { /* The active tab can also keep its seat in memory. */ }
    }
    const endpoint = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000'
    const client = io(endpoint.replace(/\/$/, '') + '/body-doubling', {
      path: '/socket',
      transports: ['websocket', 'polling'],
      tryAllTransports: true,
      autoConnect: false,
    })
    socket.current = client
    let servers: RTCIceServer[] = []

    function stopMedia() {
      generation.current++
      peers.current.forEach(peer => peer.close())
      peers.current.clear()
      stream.current?.getTracks().forEach(track => track.stop())
      stream.current = null
      setLocal(null)
      setRemote({})
      setBusy(false)
      setCallError(false)
      setMediaError('')
    }
    function finish(message: string) {
      const saved = admission.current
      if (saved) {
        try { sessionStorage.removeItem(storageKey(saved.id)) } catch { /* optional storage */ }
      }
      admission.current = null
      setEnded(message)
      client.disconnect()
      stopMedia()
    }

    client.on('connect', () => {
      setOnline(true)
      setConnectionIssue(false)
      if (admission.current) {
        setEntering(true)
        client.emit('enter', admission.current)
      } else if (id) client.emit('preview', id)
    })
    client.on('disconnect', () => {
      setOnline(false)
      setEntering(false)
      stopMedia()
    })
    client.on('connect_error', error => {
      setConnectionIssue(true)
      setOnline(false)
      if (!client.active) finish(error.message === 'Invalid namespace'
        ? 'The video service is unavailable. Please try again later.'
        : 'The video service could not connect. Please try again later.')
    })
    client.on('preview', (info: Preview) => {
      if (info.error) finish(info.error)
      else setPreview(info)
    })
    client.on('entered', (saved: Admission) => {
      admission.current = saved
      id = saved.id
      setInvite(id)
      setEntering(false)
      try { sessionStorage.setItem(storageKey(id), JSON.stringify(saved)) } catch { /* optional storage */ }
      window.history.replaceState(window.history.state, '', '#' + id)
    })
    client.on('ice', (config: RTCIceServer[]) => { servers = config })
    client.on('state', (next: VideoRoomSnapshot | null) => {
      if (!next || !Array.isArray(next.members) || typeof next.settings?.focus !== 'number' ||
        typeof next.readinessVersion !== 'number') {
        finish('This session requires an updated video server.')
        return
      }
      setState(next)
      setDeadline(next.endsAt === null ? null : performance.now() + next.endsAt - next.now)
      const current = new Set(next.members.map(member => member.callId))
      peers.current.forEach((peer, id) => {
        if (current.has(id)) return
        peer.close()
        peers.current.delete(id)
        setRemote(previous => {
          const streams = { ...previous }
          delete streams[id]
          return streams
        })
      })
      for (const member of next.members) {
        if (peers.current.has(member.callId)) continue
        try {
          const peer = new FocusPeer(member.callId, servers, member.offerer, () => stream.current,
            signal => { if (client.connected) client.emit('signal', signal) },
            media => setRemote(previous => ({ ...previous, [member.callId]: media })),
            () => setCallError(true))
          peers.current.set(member.callId, peer)
        } catch { setCallError(true) }
      }
    })
    client.on('signal', (signal: Signal) => peers.current.get(signal.callId)?.receive(signal))
    client.on('closed', finish)
    client.on('denied', finish)
    client.connect()
    // Browsers may keep a navigated-away document alive in the back/forward cache.
    const suspend = () => { client.disconnect(); stopMedia() }
    const restore = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload() }
    window.addEventListener('pagehide', suspend)
    window.addEventListener('pageshow', restore)
    return () => {
      window.removeEventListener('pagehide', suspend)
      window.removeEventListener('pageshow', restore)
      client.removeAllListeners()
      client.disconnect()
      socket.current = null
      stopMedia()
    }
  }, [])

  function enter(name: string) {
    if (!socket.current?.connected || !name.trim()) return
    setEntering(true)
    socket.current.emit('enter', { id: invite || null, name: name.trim() })
  }

  async function toggle(kind: MediaKind) {
    if (busy || !socket.current?.connected) return
    const version = generation.current
    const publish = () => {
      const tracks = stream.current?.getTracks() ?? []
      setLocal(tracks.length ? new MediaStream(tracks) : null)
      socket.current?.emit('media', {
        audio: tracks.some(track => track.kind === 'audio'),
        video: tracks.some(track => track.kind === 'video'),
      })
      peers.current.forEach(peer => peer.syncTracks().catch(() => { if (version === generation.current) setCallError(true) }))
    }
    setBusy(true)
    setMediaError('')
    try {
      const old = stream.current?.getTracks().find(track => track.kind === kind)
      if (old) {
        old.stop()
        stream.current?.removeTrack(old)
      } else {
        const acquired = await navigator.mediaDevices.getUserMedia({ [kind]: true })
        if (version !== generation.current) {
          acquired.getTracks().forEach(track => track.stop())
          return
        }
        const track = acquired.getTracks()[0]
        if (!stream.current) stream.current = new MediaStream()
        stream.current.addTrack(track)
        track.onended = () => {
          if (version !== generation.current) return
          stream.current?.removeTrack(track)
          publish()
        }
      }
      publish()
    } catch {
      if (version === generation.current) setMediaError('Could not open the ' + (kind === 'video' ? 'camera' : 'microphone') + '. Check your browser permissions and device.')
    } finally {
      if (version === generation.current) setBusy(false)
    }
  }

  function leave() {
    if (socket.current?.connected) socket.current.emit('leave')
  }

  function controlTimer(action: 'pause' | 'resume') {
    if (socket.current?.connected) socket.current.emit(action)
  }

  function setReady(ready: boolean) {
    if (socket.current?.connected && state) socket.current.emit('set-ready', ready, state.readinessVersion)
  }

  function setTimerSetting(key: TimerSetting, value: number) {
    if (socket.current?.connected) socket.current.emit('timer-setting', key, value)
  }

  return { state, local, remote, invite, preview, entering, ended, online, connectionIssue, busy, mediaError, callError, deadline,
    enter, toggle, leave, controlTimer, setReady, setTimerSetting, retry: () => { setCallError(false); socket.current?.emit('retry-call') } }
}
