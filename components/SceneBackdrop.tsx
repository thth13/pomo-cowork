'use client'

import { useEffect, useRef, useState } from 'react'
import type { BACKGROUNDS } from '@/lib/appearance'
import { useReducedMotionPreference } from '@/hooks/useReducedMotionPreference'
import { useAppearanceStore } from '@/store/useAppearanceStore'
import { TimerEffects, WallpaperEffects } from './TimerEffects'

type Background = (typeof BACKGROUNDS)[number]

// This layer lives inside the fullscreen stage. It never changes Classic's
// background, contrast sampling or media loading state.
export default function SceneBackdrop({ background }: { background?: Background }) {
  const video = useRef<HTMLVideoElement>(null)
  const reduced = useReducedMotionPreference()
  const paused = useAppearanceStore(state => state.videoPaused)
  const effect = useAppearanceStore(state => state.timerEffect)
  const [visible, setVisible] = useState(false)
  const [ready, setReady] = useState(false)
  const playing = visible && !paused && !reduced

  useEffect(() => {
    const update = () => setVisible(!document.hidden)
    update()
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])

  useEffect(() => {
    const element = video.current
    if (!element) return
    if (playing) void element.play().catch(() => { /* Keep the poster. */ })
    else element.pause()
    return () => element.pause()
  }, [playing])

  return <div className="scene-backdrop" aria-hidden="true">
    {background?.kind === 'default' && <div className="workspace-background-grid" data-background-id={background.id} />}
    {background?.kind === 'video' && <video ref={video} src={background.src} poster={background.preview}
      muted loop playsInline preload="none" tabIndex={-1} disablePictureInPicture disableRemotePlayback />}
    {background?.kind === 'image' && <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={background.src} alt="" data-pixel-art={'animation' in background || undefined} onLoad={() => setReady(true)}
        onError={event => { if (event.currentTarget.getAttribute('src') !== background.preview) event.currentTarget.src = background.preview }} />
      {ready && !reduced && <WallpaperEffects background={background} effect={effect} paused={!playing} />}
    </>}
    {!reduced && <TimerEffects effect={effect} paused={!visible} />}
  </div>
}
