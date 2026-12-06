import type { CSSProperties } from 'react'

const bulbs = [
  { left: 10, depth: 60 }, { left: 23, depth: 84 }, { left: 36, depth: 96 },
  { left: 50, depth: 100 },
  { left: 64, depth: 96 }, { left: 77, depth: 84 }, { left: 90, depth: 60 },
]

export function ChristmasGarland() {
  return (
    <span className="christmas-garland" aria-hidden="true">
      {['left', 'center', 'right'].map(strand => (
        <span className="christmas-garland-strand" key={strand}>
          {bulbs.map(({ left, depth }) => (
            <span className="christmas-garland-bulb" key={left} style={{ left: `${left}%`, top: `${depth}%` }} />
          ))}
        </span>
      ))}
    </span>
  )
}

const flakes = Array.from({ length: 84 }, (_, index) => {
  const duration = 11 + (index * 5) % 17

  return {
    left: `${(index * 37.37) % 100}%`,
    width: `${2 + (index * 7) % 6}px`,
    opacity: 0.38 + (index % 5) * 0.11,
    animationDuration: `${duration}s`,
    animationDelay: `${-duration * ((index * 0.618) % 1)}s`,
    '--snow-drift': `${(index * 47) % 150 - 75}px`,
  } as CSSProperties
})

export function ChristmasSnow({ paused }: { paused: boolean }) {
  return (
    <div className="christmas-snow" data-paused={paused} aria-hidden="true">
      {flakes.map((style, index) => <span key={index} style={style} />)}
    </div>
  )
}
