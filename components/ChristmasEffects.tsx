'use client'

import { useAppearanceStore } from '@/store/useAppearanceStore'

const bulbs = [
  { left: 10, depth: 60 }, { left: 23, depth: 84 }, { left: 36, depth: 96 },
  { left: 50, depth: 100 },
  { left: 64, depth: 96 }, { left: 77, depth: 84 }, { left: 90, depth: 60 },
]

export function GarlandStrand() {
  return (
    <span className="christmas-garland-strand">
      {bulbs.map(({ left, depth }) => (
        <span className="christmas-garland-bulb" key={left} style={{ left: `${left}%`, top: `${depth}%` }} />
      ))}
    </span>
  )
}

export function ChristmasPanelGarland() {
  const parcel = useAppearanceStore(state => state.windowDesign === 'christmas-parcel')
  if (!parcel) return null
  return (
    <span className="christmas-garland christmas-panel-garland" data-parcel aria-hidden="true">
      <GarlandStrand />
    </span>
  )
}

export function ChristmasDecorations({ parcel }: { parcel: boolean }) {
  return (
    <>
      {parcel && <span className="christmas-snowdrifts" aria-hidden="true" />}
      <span className="christmas-garland" data-parcel={parcel || undefined} aria-hidden="true">
        {['left', 'center', 'right'].map(strand => <GarlandStrand key={strand} />)}
      </span>
    </>
  )
}
