import { useEffect, useRef, useState } from 'react'
import { io, type Socket } from 'socket.io-client'
import { useAuthStore } from '@/store/useAuthStore'
import { FocusPeer, type Signal } from '@/app/(tools)/body-doubling-online/video/peer'

type PeerState = { camera: boolean; callId?: string; servers: RTCIceServer[]; host: boolean }

export function usePairVideo(id: string | null) {
  const token = useAuthStore(state => state.token)
  const client = useRef<Socket>()
  const local = useRef<MediaStream | null>(null)
  const generation = useRef(0)
  const [camera, setCamera] = useState<MediaStream | null>(null)
  const [remote, setRemote] = useState<MediaStream | null>(null)
  const [invited, setInvited] = useState(false)
  const [failed, setFailed] = useState(false)
  const [pending, setPending] = useState(false)

  function stop() {
    generation.current++
    local.current?.getTracks().forEach(track => track.stop())
    local.current = null
    setCamera(null)
    setRemote(null)
    setPending(false)
    if (client.current?.connected) client.current.emit('camera', false)
  }

  useEffect(() => {
    if (!id || !token) return
    const endpoint = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000'
    const socket = io(endpoint.replace(/\/$/, '') + '/focus-friends', {
      path: '/socket', auth: { token, id }, transports: ['websocket', 'polling'], tryAllTransports: true,
    })
    client.current = socket
    let peer: FocusPeer | undefined
    function close() {
      peer?.close()
      peer = undefined
      setRemote(null)
    }
    function fail() {
      close()
      stop()
      setFailed(true)
    }
    socket.on('peer', ({ camera, callId, host, servers }: PeerState) => {
      close()
      setInvited(camera)
      if (!callId || !local.current) return
      try {
        peer = new FocusPeer(callId, servers, host, () => local.current,
          signal => { if (socket.connected) socket.emit('signal', signal) }, setRemote, fail)
      } catch { fail() }
    })
    socket.on('signal', (signal: Signal) => {
      if (peer && peer.id === signal.callId) peer.receive(signal)
    })
    socket.on('disconnect', () => {
      setInvited(false)
      if (local.current) fail()
      else stop()
    })
    return () => {
      close()
      stop()
      setInvited(false)
      setFailed(false)
      socket.removeAllListeners()
      socket.disconnect()
      client.current = undefined
    }
  }, [id, token])

  async function toggle() {
    setFailed(false)
    if (local.current || pending) return stop()
    const socket = client.current
    if (!socket?.connected) {
      socket?.connect()
      setFailed(true)
      return
    }
    const attempt = ++generation.current
    setPending(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 480 } }, audio: false })
      if (attempt !== generation.current || !socket.connected) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      local.current = stream
      stream.getVideoTracks()[0].onended = stop
      setCamera(stream)
      socket.emit('camera', true)
    } catch {
      if (attempt === generation.current) setFailed(true)
    } finally {
      if (attempt === generation.current) setPending(false)
    }
  }
  return { camera, remote, invited, toggle, failed, pending, stop }
}
