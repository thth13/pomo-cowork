'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { useI18n } from '@/components/I18nProvider'
import SceneTools from '../SceneTools'
import FocusStage from './FocusStage'

const wallpaperDirectory = '/backgrounds/aesthetic'
const wallpaperStorageKey = 'pomo:aesthetic-wallpaper'
const wallpapers = [
  { id: 'alpine-lake', en: 'Alpine lake', es: 'Lago alpino', position: 'center' },
  { id: 'desert-dusk', en: 'Sand dunes', es: 'Dunas de arena', position: '57% center' },
  { id: 'quiet-coast', en: 'Misty coast', es: 'Costa entre niebla', position: '54% center' },
] as const

type Wallpaper = (typeof wallpapers)[number]

export default function AestheticTimerStage({ home = false, showTools = true, backdrop, heading, sounds, children }: { home?: boolean; showTools?: boolean; backdrop?: ReactNode; heading?: string; sounds: ReactNode; children: ReactNode }) {
  const { language } = useI18n()
  const [wallpaper, setWallpaper] = useState<Wallpaper>(wallpapers[0])

  useEffect(() => {
    if (home) return
    try {
      const savedId = localStorage.getItem(wallpaperStorageKey)
      const savedWallpaper = wallpapers.find(({ id }) => id === savedId)
      if (savedWallpaper) setWallpaper(savedWallpaper)
    } catch { /* The current choice remains usable without storage. */ }
  }, [home])

  function selectWallpaper(next: Wallpaper) {
    setWallpaper(next)
    try { localStorage.setItem(wallpaperStorageKey, next.id) } catch { /* Keep the current choice in memory. */ }
  }

  return <FocusStage
    presentation="aesthetic"
    backdrop={<div className="aesthetic-wallpaper" aria-hidden="true"
      style={home ? undefined : { backgroundImage: `url(${wallpaperDirectory}/${wallpaper.id}.webp)`, backgroundPosition: wallpaper.position }}>{backdrop}</div>}
    toolbarControls={<>
      {!home && <div className="aesthetic-wallpapers" role="group" aria-label={language === 'es' ? 'Fondos de pantalla' : 'Wallpapers'}>
        {wallpapers.map(scene => <button key={scene.id} type="button" aria-pressed={scene === wallpaper}
          aria-label={scene[language]} title={scene[language]} onClick={() => selectWallpaper(scene)}>
          <span aria-hidden="true" style={{ backgroundImage: `url(${wallpaperDirectory}/${scene.id}-thumb.webp)` }} />
        </button>)}
      </div>}
      {sounds}
    </>}
  >
    <div className="aesthetic-instrument">
      {heading && <h1 id="timer-heading">{heading}</h1>}
      {children}
      {showTools && <SceneTools />}
    </div>
  </FocusStage>
}
