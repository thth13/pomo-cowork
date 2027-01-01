'use client'

import type { CSSProperties, ReactNode, Ref } from 'react'
import type { TimerFont } from '@/lib/appearance'
import { useAppearanceStore } from '@/store/useAppearanceStore'
import { SessionType } from '@/types'
import TimerStyleFace from './TimerStyleFace'

/** What a group session shows on the personal timer in place of its own time and buttons. */
export interface TimerView {
  seconds: number
  progress: number
  moving: boolean
  type: SessionType
  label: string
  /** The line above the clock. */
  status: ReactNode
  /** Takes the place of the buttons below the clock. */
  below: ReactNode
}
/** Keeps a view up to date and draws it with the timer's own panel. */
export type RoomTimer = (render: (view: TimerView) => ReactNode) => ReactNode

interface TimerScreenProps {
  seconds: number
  progress: number
  label: string
  moving: boolean
  status?: ReactNode
  tracking?: boolean
  /** One continuous progress line instead of blocks. */
  plainTrack?: boolean
  font?: TimerFont
  anchor?: Ref<HTMLDivElement>
  children?: ReactNode
}

/** The clock in the font and style chosen in the appearance settings. */
export function TimerScreen({ seconds, progress, label, moving, status, tracking = false, plainTrack = false, font, anchor, children }: TimerScreenProps) {
  const timerStyle = useAppearanceStore(state => state.timerStyle)
  const timerFont = useAppearanceStore(state => font ?? state.timerFont)
  const pad = (value: number) => String(value).padStart(2, '0')
  const minutes = pad(Math.floor(seconds / 60))
  const rest = pad(seconds % 60)
  const time = `${minutes}:${rest}`
  return <div className="pixel-timer-screen" ref={anchor}
    style={{ '--timer-progress': `${Math.max(0, Math.min(100, progress))}%` } as CSSProperties}>
    {status && <div className="pixel-timer-status"><span className="pixel-led timer-mode-marker" aria-hidden="true" />{status}</div>}
    {children}
    <div className={`pixel-timer-digits ${seconds >= 6000 ? 'pixel-timer-digits-long' : ''}`} data-timer-font={timerFont} data-timer-style={timerStyle} role="timer" aria-label={label}>
      {timerStyle === 'progress-bar' ? <span className="timer-numerals" style={{ '--timer-character-count': time.length } as CSSProperties}>
        <span className="timer-number-card">{minutes}</span>:<span className="timer-number-card">{rest}</span>
      </span> : <TimerStyleFace moving={moving} style={timerStyle} time={time} progress={tracking ? null : progress} label={label} />}
    </div>
    {timerStyle === 'progress-bar' && !tracking && <div className="pixel-timer-track" role="progressbar" aria-label={label} aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
      {!plainTrack && Array.from({ length: 24 }, (_, i) => <span key={i} className={progress >= (i + 1) / 24 * 100 ? 'filled' : ''} />)}
    </div>}
  </div>
}

/** The personal timer's panel following a group session: nothing to start, pause or switch. */
export function RoomTimerPanel({ view, font, plainTrack, children }: { view: TimerView; font?: TimerFont; plainTrack?: boolean; children?: ReactNode }) {
  return <div className="flex flex-col items-center" data-timer-panel data-timer-mode={view.type}>
    <TimerScreen seconds={view.seconds} progress={view.progress} label={view.label} moving={view.moving} status={view.status}
      font={font} plainTrack={plainTrack}>{children}</TimerScreen>
    {view.below}
  </div>
}
