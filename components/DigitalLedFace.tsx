// Segments run clockwise from the top, followed by the middle bar.
const segments = ['M4 2H16', 'M19 5V16', 'M19 22V33', 'M16 36H4', 'M1 33V22', 'M1 16V5', 'M4 19H16']
const litSegments = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg']

export default function DigitalLedFace({ time }: { time: string }) {
  const width = 26 * (time.length - 1) + 8
  return <span className="timer-led">
    <span className="sr-only">{time}</span>
    <svg viewBox={`-2 -2 ${width + 4} 42`} aria-hidden="true">
      {Array.from(time, (digit, index) => {
        const x = index * 26 - (index > time.indexOf(':') ? 12 : 0)
        if (digit === ':') return <g key={index} fill="currentColor"><circle cx={x + 4} cy="12" r="2" /><circle cx={x + 4} cy="26" r="2" /></g>
        return <g key={index} transform={`translate(${x} 0)`} stroke="currentColor" strokeWidth="3.3" strokeLinecap="round">
          {segments.map((d, i) => <path key={d} d={d} opacity={litSegments[Number(digit)]?.includes('abcdefg'[i]) ? 1 : .09} />)}
        </g>
      })}
    </svg>
  </span>
}
