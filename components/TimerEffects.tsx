'use client'

import { memo, type CSSProperties } from 'react'
import { isAnimatedBackground, type BACKGROUNDS, type TimerEffect } from '@/lib/appearance'
import PixelCampfireEffects from './PixelCampfireEffects'
import PixelAutumnEffects from './PixelAutumnEffects'
import styles from './TimerEffects.module.css'

type Animation = Exclude<TimerEffect, 'none'>

// Each preview uses the same motion as the full-size layer, with fewer particles.
const effects = {
  rain:      { count: 160, preview: 28, seconds: 1.5 },
  snow:      { count: 84,  preview: 18, seconds: 24 },
  autumn:    { count: 26,  preview: 9,  seconds: 21 },
  sakura:    { count: 44,  preview: 12, seconds: 19 },
  fireflies: { count: 36,  preview: 10, seconds: 12 },
  stars:     { count: 80,  preview: 20, seconds: 6 },
} satisfies Record<Animation, { count: number; preview: number; seconds: number }>

function Leaf({ maple }: { maple: boolean }) {
  return <svg viewBox="0 0 32 36">
    <path fill="currentColor" d={maple
      ? 'M16 1 20 9 24 6 22 17 28 12 28 16 32 16 25 24 26 27 16 26 6 27 7 24 0 16 4 16 4 12 10 17 8 6 12 9Z'
      : 'M16 1C14 7 3 9 5 20Q6 27 16 30Q27 27 27 17C26 10 20 9 16 1Z'} />
    <path d="M16 8V34M16 22 8 17M16 22 24 16" fill="none" stroke="#76301c" strokeWidth="1.5" opacity=".55" />
    <path d="M16 10 12 18 16 26Z" fill="#fff3ab" opacity=".5" />
  </svg>
}

function Petal() {
  return <svg viewBox="0 0 24 28">
    <path fill="currentColor" d="M5 27C-3 17 0 1 13 1L15 6 20 3C28 13 18 24 5 27Z" />
    <path fill="#fff8f4" opacity=".65" d="M5 27C4 14 12 13 20 3 26 13 17 23 5 27Z" />
  </svg>
}

interface TimerEffectsProps {
  effect: TimerEffect | null
  preview?: boolean
  paused?: boolean
}

export const TimerEffects = memo(function TimerEffects({ effect, preview, paused }: TimerEffectsProps) {
  if (!effect || effect === 'none') return null
  const config = effects[effect]
  return <span className={styles.field} data-effect={effect} data-preview={preview || undefined}
    data-paused={paused || undefined} aria-hidden="true">
    {Array.from({ length: preview ? config.preview : config.count }, (_, i) => {
      const depth = ((i * 31 + 19) % 97) / 97
      const phase = (i * .56984 + .25) % 1
      const duration = config.seconds * (1.12 - depth * .66)
      const style = {
        '--x': (i * .618034 + .16) % 1,
        '--y': (phase * 94 + 3) + '%',
        '--depth': depth,
        '--drift': preview ? '0px' : ((i * 47) % 150 - 75) + 'px',
        '--period': duration + 's',
        '--delay': -duration * phase + 's',
      } as CSSProperties
      return <i key={i} style={style}>
        {effect === 'autumn' && <Leaf maple={i % 2 === 0} />}
        {effect === 'sakura' && <Petal />}
      </i>
    })}
    {effect === 'stars' && <><b /><b /></>}
  </span>
})

// Preserve the fire on its logs when the timer replaces the floating particles.
export function WallpaperEffects({ background, effect, paused }: {
  background: (typeof BACKGROUNDS)[number]
  effect: TimerEffect | null
  paused: boolean
}) {
  if (!('animation' in background) || !isAnimatedBackground(background, effect)) return null
  return background.animation === 'campfire'
    ? <PixelCampfireEffects paused={paused} showFireflies={effect === null} />
    : <PixelAutumnEffects paused={paused} />
}
