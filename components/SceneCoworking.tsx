'use client'

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { ChevronDown, Compass, Crown, Eye, EyeOff, UsersRound } from 'lucide-react'
import { useRoomSessions } from '@/hooks/useRoomSessions'
import { SessionStatus, SessionType } from '@/types'
import { hasActiveProAccess } from '@/lib/proAccess'
import type { TimerScene } from '@/lib/timerScenes'
import { premiumProfile, useAuthStore } from '@/store/useAuthStore'
import { useConnectionStore } from '@/store/useConnectionStore'
import { useFocusPreferencesStore } from '@/store/useFocusPreferencesStore'
import { useRoomStore } from '@/store/useRoomStore'
import { useI18n } from './I18nProvider'
import ActiveSessions from './ActiveSessions'
import RoomSwitch from './RoomSwitch'
import './sceneCoworking.css'

const Paywall = dynamic(() => import('./PaywallModal').then(module => module.PaywallModal))

export default function SceneCoworking({ scene, sharedFocus, groupRoom }: {
  scene: Exclude<TimerScene, 'classic'>
  sharedFocus?: boolean
  /** The open room of a group session: its people stand in for the active sessions. */
  groupRoom?: { label: string; count: number; people: (collapsed: boolean) => ReactNode }
}) {
  const { language, t } = useI18n()
  const es = language === 'es'
  const connected = useConnectionStore(state => state.isConnected)
  const { sessions, pairs } = useRoomSessions()
  const count = new Set(sessions
    .filter(session => (session.status ?? SessionStatus.ACTIVE) === SessionStatus.ACTIVE &&
      (session.type === SessionType.WORK || session.type === SessionType.TIME_TRACKING))
    .map(session => session.userId)).size + pairs.length * 2
  const room = useRoomStore(state => state.currentRoomId ? state.currentRoomName : null)
  const offline = useFocusPreferencesStore(state => state.offline)
  const sync = useFocusPreferencesStore(state => state.syncStatus)
  const pro = useAuthStore(state => hasActiveProAccess(premiumProfile(state)))
  const [paywall, setPaywall] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState(false)
  const wideQuery = scene === 'cozy' || scene === 'anime' ? '(min-width: 1560px)' : '(min-width: 1160px)'

  useLayoutEffect(() => {
    const wide = window.matchMedia(wideQuery)
    const syncLayout = () => setExpanded(wide.matches)
    syncLayout()
    wide.addEventListener('change', syncLayout)
    return () => wide.removeEventListener('change', syncLayout)
  }, [wideQuery])

  // The narrow coworking panel floats over the clock.
  useLayoutEffect(() => {
    if (sharedFocus && !window.matchMedia(wideQuery).matches) setExpanded(false)
  }, [sharedFocus, wideQuery])

  const title = groupRoom?.label ?? 'Coworking'
  const presence = groupRoom ? String(groupRoom.count) : offline ? (es ? 'Sin conexión' : 'Offline')
    : connected || pairs.length ? `${count} ${t.nav.online}` : (es ? 'Conectando…' : 'Connecting…')
  const privacy = offline ? (es ? 'Mostrar mi sesión en la sala' : 'Show my session to coworkers')
    : (es ? 'Ocultar mi sesión en la sala' : 'Hide my session from coworkers')
  const privateRooms = es ? 'Salas privadas · Pro' : 'Private rooms · Pro'

  return <aside className="scene-coworking" aria-label="Coworking" data-expanded={expanded}
    onKeyDown={event => {
      if (event.key !== 'Escape' || !expanded || paywall || event.defaultPrevented) return
      event.stopPropagation()
      setExpanded(false)
      trigger.current?.focus()
    }}>
    <button type="button" ref={trigger} className="scene-coworking-toggle" aria-expanded={expanded}
      aria-controls="scene-coworking-body" aria-label={`${title} · ${presence}`}
      title={`${title} · ${presence}`} onClick={() => setExpanded(!expanded)}>
      {offline && !groupRoom ? <EyeOff size={18} /> : <UsersRound size={18} />}
      <strong>{title}</strong>
      <span data-live={!groupRoom && !offline && connected}>{presence}</span>
      <ChevronDown size={15} />
    </button>
    <div id="scene-coworking-body" hidden={!expanded}>
      {expanded && groupRoom?.people(false)}
      {expanded && !groupRoom && !offline && <>
        <RoomSwitch />
        {room && <span className="scene-room-name">{room}</span>}
        {(connected || pairs.length > 0) && <ActiveSessions variant="page" />}
      </>}
      {!groupRoom && <div className="scene-coworking-actions">
        <Link href="/rooms"><Compass size={16} />{es ? 'Salas' : 'Rooms'}</Link>
        {!pro && <button type="button" aria-label={privateRooms} title={privateRooms} onClick={() => setPaywall(true)}>
          <Crown size={16} />
        </button>}
        <button type="button" aria-label={privacy} title={privacy} disabled={sync === 'loading' || sync === 'saving'}
          onClick={() => void useFocusPreferencesStore.getState().update({ offline: !offline })}>
          {offline ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>}
      {sync === 'error' && <button type="button" className="scene-retry" onClick={() => void useFocusPreferencesStore.getState().retry()}>
        {es ? 'Reintentar' : 'Retry saving'}
      </button>}
    </div>
    {paywall && <Paywall onClose={() => setPaywall(false)} />}
  </aside>
}
