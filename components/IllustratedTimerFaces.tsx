import { useId } from 'react'

export function AnalogDial({ time }: { time: string }) {
  const [minutes, seconds] = time.split(':').map(Number)
  return <g stroke="currentColor" strokeLinecap="round">
    {Array.from({ length: 60 }, (_, i) => (
      <path key={i} d={i % 5 === 0 ? 'M60 3v6' : 'M60 3v2'}
        opacity={i % 5 === 0 ? .95 : .45} strokeWidth={i % 5 === 0 ? 2 : 1}
        transform={`rotate(${i * 6} 60 60)`} />
    ))}
    <path d="M60 60V26" strokeWidth="3.4" transform={`rotate(${minutes * 6 + seconds / 10} 60 60)`} />
    <g className="timer-accent">
      <path d="M60 69V14" stroke="currentColor" strokeWidth="1.5" transform={`rotate(${seconds * 6} 60 60)`} />
      <circle cx="60" cy="60" r="3.6" fill="currentColor" stroke="none" />
    </g>
  </g>
}

// The waves repeat after 96 and 120 units respectively.
const surface = 'M0 0c16 3 30 5 48 0s32-3 48 0c16 3 30 5 48 0s32-3 48 0c16 3 30 5 48 0'
const bubbles = [[26, 86, 1.6], [32, 78, .8], [88, 67, 1.3], [84, 72, .65], [49, 103, 1]] as const

export function LiquidGauge({ fraction, moving }: { fraction: number; moving: boolean }) {
  const id = useId()
  const level = 13 + fraction * 109
  return <>
    <defs>
      <clipPath id={id + '-glass'}><circle cx="60" cy="60" r="55" /></clipPath>
      <linearGradient id={id + '-depth'} x2="0" y2="1">
        <stop stopColor="#9df7ff" stopOpacity=".68" />
        <stop offset=".13" stopColor="#36c9ec" stopOpacity=".56" />
        <stop offset=".65" stopColor="#1686d0" stopOpacity=".65" />
        <stop offset="1" stopColor="#065694" stopOpacity=".82" />
      </linearGradient>
      <radialGradient id={id + '-rim'}>
        <stop offset=".72" stopColor="#143653" stopOpacity="0" />
        <stop offset=".94" stopColor="#112c49" stopOpacity=".25" />
        <stop offset="1" stopColor="#d9faff" stopOpacity=".4" />
      </radialGradient>
      <linearGradient id={id + '-edge'} x1=".2" y1="0" x2=".8" y2="1">
        <stop stopColor="#fff" stopOpacity=".9" />
        <stop offset=".48" stopColor="#c2efff" stopOpacity=".22" />
        <stop offset="1" stopColor="#c2efff" stopOpacity=".75" />
      </linearGradient>
      <radialGradient id={id + '-light'}>
        <stop stopColor="#b3ffff" stopOpacity=".62" />
        <stop offset="1" stopColor="#77eaff" stopOpacity="0" />
      </radialGradient>
    </defs>
    <g clipPath={`url(#${id}-glass)`} data-water-moving={moving}>
      <circle cx="60" cy="60" r="55" fill="#b4edff" opacity=".08" />
      <g className="timer-water-level" style={{ transform: `translateY(${level}px)` }}>
        <path className="timer-water-back" d="M0-3q30-6 60 0t60 0t60 0t60 0v120H0Z" fill="#8eeaff" fillOpacity=".32" />
        <g className="timer-water-front">
          <path d={surface + 'v120H0Z'} fill={`url(#${id}-depth)`} />
          <path d={surface} fill="none" stroke="#e2ffff" strokeWidth=".8" strokeOpacity=".82" />
          <path d={surface} transform="translate(0 1.4)" fill="none" stroke="#087db6" strokeOpacity=".24" />
        </g>
      </g>
      <g opacity={Math.min(1, (1 - fraction) * 6)}>
        <ellipse cx="69" cy="105" rx="37" ry="10" fill={`url(#${id}-light)`} transform="rotate(-10 69 105)" />
        {bubbles.map(([x, y, r], i) => (
          <g key={x} opacity={Math.min(1, Math.max(0, (y - level - 10) / 8))}>
            <g className="timer-water-bubble" style={{ animationDelay: `-${i * 1.7}s` }}>
              <circle cx={x} cy={y} r={r} fill="none" stroke="#dbffff" strokeOpacity=".5" strokeWidth=".35" />
              <circle cx={x - r * .35} cy={y - r * .4} r={r * .3} fill="white" />
            </g>
          </g>
        ))}
      </g>
      <circle cx="60" cy="60" r="55" fill={`url(#${id}-rim)`} />
      <path d="M14 42a50 50 0 0 1 19-24M39 15l4-1.6M105 76a49 49 0 0 1-13 20"
        stroke="white" strokeWidth="1.7" strokeLinecap="round" fill="none" opacity=".62" />
    </g>
    <circle cx="60" cy="60" r="56" fill="none" stroke={`url(#${id}-edge)`} strokeWidth="1.3" />
  </>
}

export function OrbitDial({ fraction }: { fraction: number }) {
  const angle = fraction * 2 * Math.PI
  return <>
    <g transform="rotate(-12 110 60)">
      <ellipse cx="110" cy="60" rx="100" ry="44" fill="none" stroke="currentColor" opacity=".4" />
      <ellipse cx="110" cy="60" rx="92" ry="39" fill="none" stroke="currentColor" strokeDasharray="1 5" opacity=".32" />
      <g className="timer-accent" fill="currentColor" transform={`translate(${110 + 100 * Math.sin(angle)} ${60 - 44 * Math.cos(angle)})`}>
        <circle r="10" opacity=".18" />
        <circle r="5.5" />
        <ellipse rx="9" ry="2.5" fill="none" stroke="currentColor" transform="rotate(-18)" />
      </g>
    </g>
    <g fill="currentColor">
      <path d="M44 17q1 7 7 8-6 1-7 8-1-7-7-8 6-1 7-8M181 87q1 5 5 6-4 1-5 6-1-5-5-6 4-1 5-6" />
      <circle cx="55" cy="17" r="1.6" /><circle cx="169" cy="101" r="1.4" />
    </g>
  </>
}

export function GrowingPlant({ fraction }: { fraction: number }) {
  const growth = .62 + .38 * fraction
  const bloom = .48 + .52 * fraction
  return <g transform="translate(32 44)">
    <g className="timer-sprout-soft">
      <path fill="#bc674c" d="M-13 0H13L10 15Q10 17 7 17H-7Q-10 17-10 15Z" />
      <rect x="-15" y="-2" width="30" height="6" rx="2" fill="#eea17a" />
      <g transform={`scale(${growth})`}>
        <path d="M0-2V-33" stroke="#64bb75" strokeWidth="3" strokeLinecap="round" />
        <path fill="#78ca83" d="M0-10Q-17-8-20-23Q-4-25 0-10" />
        <path fill="#a2de89" d="M0-17Q3-31 20-29Q18-15 0-17" />
        <g transform={`translate(0 -34) scale(${bloom})`} fill="#fff3d5">
          {[0, 72, 144, 216, 288].map(angle => <ellipse key={angle} cy="-5" rx="3.7" ry="4.5" transform={`rotate(${angle})`} />)}
          <circle r="3" fill="#ffbc50" />
        </g>
      </g>
    </g>
    <g className="timer-sprout-pixel" shapeRendering="crispEdges">
      <path fill="#bf694e" d="M-12 0H12V12H9V18H-9V12H-12Z" />
      <path fill="#f4a47d" d="M-15-3H15V3H-15ZM-9 6H-6V12H-9Z" />
      <g transform={`scale(${growth})`}>
        <path fill="#60b87a" d="M-2-3V-33H2V-3Z" />
        <path fill="#80d18b" d="M-2-12H-12V-15H-18V-21H-21V-27H-9V-24H-5V-21H-2Z" />
        <path fill="#a5e590" d="M2-16V-22H6V-25H10V-28H21V-22H18V-19H12V-16Z" />
        <g transform={`translate(0 -35) scale(${bloom})`}>
          <path fill="#fff3d5" d="M-4-9H4V-4H9V4H4V9H-4V4H-9V-4H-4Z" />
          <path fill="#ffbc50" d="M-3-3H3V3H-3Z" />
        </g>
      </g>
    </g>
  </g>
}
