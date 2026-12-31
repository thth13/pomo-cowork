import { constellation, starShape } from '@/lib/wrapped/constellation'

const diamond = starShape.map(p => p.join(',')).join(' ')

export function SkyChart({ stars }: { stars: number[] }) {
  const { points, path } = constellation(stars)
  return <svg className="sky-chart" viewBox="0 0 320 190" aria-hidden="true">
    <ellipse cx="160" cy="95" rx="157" ry="92" fill="#12153755" stroke="#fff3cc55" strokeDasharray="1 4" />
    {path.length > 1 && <polyline className="sky-line" points={path.map(p => [p.x, p.y].join(',')).join(' ')} pathLength={1} />}
    {points.map((p, i) => <g key={i} transform={`translate(${p.x} ${p.y}) scale(${p.radius})`} opacity={p.opacity}>
      {p.anchor
        ? <polygon points={diamond} style={{ animationDelay: `${path.indexOf(p) * .22}s` }} />
        : <circle r="1" fill="currentColor" style={{ animationDelay: `${i / points.length}s` }} />}
    </g>)}
  </svg>
}

export function Orbit({ fraction }: { fraction?: number }) {
  return <svg viewBox="-105 -93 210 186" aria-hidden="true" className="sky-orbit">
    <g stroke="currentColor" fill="none" strokeWidth=".7">
      <circle r="74" strokeDasharray="1 4" />
      <circle r="60" opacity=".4" />
      <ellipse rx="104" ry="29" transform="rotate(-26)" />
      <ellipse rx="99" ry="25" transform="rotate(-26)" opacity=".4" />
    </g>
    {fraction !== undefined ? <>
      <circle r="46" stroke="#ffffff33" strokeWidth="7" fill="#151531" />
      <circle className="sky-ring" r="46" stroke="#ffdb95" strokeWidth="7" fill="none" transform="rotate(-90)"
        pathLength={1} strokeDasharray="1" strokeDashoffset={1 - fraction} />
      <text y="8" textAnchor="middle" fill="#fff7df" fontSize="23" fontWeight="600">{fraction < .005 ? '<1' : fraction >= .995 ? '>99' : Math.round(fraction * 100)}%</text>
    </> : <g className="sky-compass">
      <polygon points={diamond} transform="scale(44)" fill="#ffdb95" />
      <polygon points={diamond} transform="rotate(45) scale(32)" fill="#ffdb95" />
      <circle r="8" fill="#fff6d8" />
    </g>}
    <g className="sky-planet">
      <circle cx="60" r="5" fill="#ffdb95" />
      <circle cx="-60" r="3" fill="#fff7df" />
    </g>
    <polygon points={diamond} transform="translate(74 -46) scale(8)" fill="#fff7df" />
    <polygon points={diamond} transform="translate(-82 49) scale(5)" fill="#ffdb95" />
  </svg>
}

export function Flight() {
  return <svg className="sky-flight" viewBox="0 0 300 78" aria-hidden="true">
    <path pathLength={1} className="sky-line" d="M12 66 Q150 -43 288 66" />
    <circle cx="12" cy="66" r="4" fill="#ffdb95" />
    <circle cx="288" cy="66" r="10" fill="none" stroke="#ffdb95" />
    <g className="sky-traveler"><polygon points={diamond} fill="#ffdb95" transform="scale(8)" /></g>
  </svg>
}

export function Medal() {
  return <svg className="sky-medal" viewBox="-48 -48 96 96" aria-hidden="true">
    <circle r="45" stroke="currentColor" strokeWidth=".8" fill="#281e48" />
    <circle r="40" stroke="currentColor" strokeWidth="5" strokeDasharray="1 3.19" fill="none" />
    <circle r="32" stroke="currentColor" strokeWidth=".8" fill="none" />
    <polygon points={diamond} transform="scale(24)" fill="currentColor" />
    <polygon points={diamond} transform="translate(-17 -12) scale(5)" fill="currentColor" />
    <polygon points={diamond} transform="translate(15 16) scale(4)" fill="currentColor" />
  </svg>
}
