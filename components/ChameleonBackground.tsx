'use client'

import type { ReactNode } from 'react'
import { useTimerStore } from '@/store/useTimerStore'
import { SessionType } from '@/types'

const tones = {
  [SessionType.WORK]: 'focus',
  [SessionType.TIME_TRACKING]: 'focus',
  [SessionType.SHORT_BREAK]: 'short-break',
  [SessionType.LONG_BREAK]: 'long-break',
}

function useSessionTone() {
  const session = useTimerStore(state => state.currentSession?.type)
  return session ? tones[session] : 'idle'
}

/** Plain while idle, then the color of the running session, as in the iOS app. */
export default function ChameleonBackground({ home, children }: { home: boolean; children?: ReactNode }) {
  const session = useSessionTone()
  // Other pages keep the plain backdrop, so their headings stay readable.
  const tone = home ? session : 'idle'
  return <div className="workspace-background chameleon" data-background-id="adaptive" data-tone={tone} aria-hidden="true">
    {/* A new element replays the reveal; the parent keeps the previous color until it ends. */}
    <div key={tone} className="chameleon-fill" />
    {children}
  </div>
}

/** Shades a chosen wallpaper in the color of the running session and clears it while idle. */
export function ChameleonVeil() {
  const tone = useSessionTone()
  const active = tone !== 'idle'
  // The `chameleon` class turns on the text colors, so it is present only during a session.
  return <div className={`workspace-background chameleon-veil${active ? ' chameleon' : ''}`} data-tone={tone} aria-hidden="true">
    <div className="chameleon-fill" />
  </div>
}
