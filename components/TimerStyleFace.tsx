import { useState, type CSSProperties } from 'react'
import DigitalLedFace from './DigitalLedFace'
import { AnalogDial, LiquidGauge, OrbitDial, GrowingPlant } from './IllustratedTimerFaces'
import type { TimerStyle } from '@/lib/appearance'

function FlipDigit({ digit }: { digit: string }) {
  const [frame, setFrame] = useState({ current: digit, previous: digit })
  if (frame.current !== digit) setFrame({ current: digit, previous: frame.current })

  return <span className="timer-flip-digit">
    <span key={`face-${digit}`}>{digit}</span>
    {frame.previous !== digit && <span key={digit} className="timer-flip-leaves">
      <span className="timer-flip-old-bottom" data-digit={frame.previous} />
      <span className="timer-flip-top" data-digit={frame.previous} />
      <span className="timer-flip-bottom" data-digit={digit} />
    </span>}
  </span>
}

interface TimerStyleFaceProps {
  style: Exclude<TimerStyle, 'progress-bar'>
  time: string
  progress: number | null
  label: string
  moving: boolean
}

export default function TimerStyleFace({ style, time, progress, label, moving }: TimerStyleFaceProps) {
  const sizing = { '--timer-character-count': time.length } as CSSProperties
  if (style === 'digital-led') return <DigitalLedFace time={time} />
  const value = progress === null ? null : Math.max(0, Math.min(100, progress))
  if (style === 'progress-ring') {
    return <span className="timer-dial timer-ring" style={sizing}>
      <svg viewBox="0 0 100 100" fill="none" aria-hidden={value === null || undefined}
        role={value === null ? undefined : 'progressbar'} aria-label={label}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={value === null ? undefined : Math.round(value)}>
        <circle className="timer-ring-track" cx="50" cy="50" r="45" />
        <g className="timer-ring-ticks" stroke="currentColor" strokeLinecap="round">
          {Array.from({ length: 12 }, (_, index) => (
            <path key={index} d={index % 3 === 0 ? 'M50 9v2.5' : 'M50 9v1'}
              transform={`rotate(${index * 30} 50 50)`} />
          ))}
        </g>
        {value !== null && <g className="timer-ring-fill">
          <circle className="timer-ring-arc" cx="50" cy="50" r="45" pathLength="100"
            strokeDasharray="100" strokeDashoffset={100 - value} transform="rotate(-90 50 50)" />
          <g className="timer-ring-marker" style={{ transform: `rotate(${value * 3.6}deg)` }}>
            <circle cx="50" cy="5" r="4.8" fill="currentColor" opacity=".2" />
            <circle cx="50" cy="5" r="2.9" fill="currentColor" />
          </g>
        </g>}
      </svg>
      <span>{time}</span>
    </span>
  }
  if (style !== 'flip-clock') {
    const fraction = (value ?? 0) / 100
    const viewBox = { analog: '0 0 120 156', liquid: '0 0 120 120', orbit: '0 0 220 120', 'growing-plant': '0 0 64 64' }[style]
    return <span className="timer-dial timer-illustration" data-face={style} style={sizing}>
      <svg viewBox={viewBox} aria-hidden={value === null || undefined}
        role={value === null ? undefined : 'progressbar'} aria-label={label}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={value === null ? undefined : Math.round(value)}>
        {style === 'analog' && <AnalogDial time={time} />}
        {style === 'liquid' && <LiquidGauge fraction={value === null ? .25 : fraction} moving={moving} />}
        {style === 'orbit' && <OrbitDial fraction={fraction} />}
        {style === 'growing-plant' && <GrowingPlant fraction={fraction} />}
      </svg>
      <span className="timer-illustration-time">{time}</span>
    </span>
  }
  return <span className="timer-flip" style={sizing}>
    <span className="sr-only">{time}</span>
    <span className="timer-flip-row" aria-hidden="true">
      {Array.from(time, (digit, i) => digit === ':' ? <span key="colon">:</span> : <FlipDigit key={time.length - i} digit={digit} />)}
    </span>
  </span>
}
