'use client'

import Image from 'next/image'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Check, ChevronDown, Image as ImageIcon, Layers, LockKeyhole, Play, Pause } from 'lucide-react'
import { sceneLabels, type TimerScene } from '@/lib/timerScenes'
import { BACKGROUNDS, isPremiumBackground, isAnimatedBackground, wallpaperEffect, type BackgroundId } from '@/lib/appearance'
import { useTimerScene } from '@/store/useTimerScene'
import { appearanceCopy } from '@/lib/i18n/appearance'
import { useAppearanceStore } from '@/store/useAppearanceStore'
import { useReducedMotionPreference } from '@/hooks/useReducedMotionPreference'
import { PaywallModal } from './PaywallModal'
import TimerScenePicker from './TimerScenePicker'
import TimerEffectPicker from './TimerEffectPicker'
import { useI18n } from './I18nProvider'

type Scene = Exclude<TimerScene, 'classic'>
const photos = [
  { id: 'alpine-lake', en: 'Alpine lake', es: 'Lago alpino' },
  { id: 'desert-dusk', en: 'Sand dunes', es: 'Dunas de arena' },
  { id: 'quiet-coast', en: 'Misty coast', es: 'Costa entre niebla' },
  { id: 'rainy-street', en: 'Rainy street', es: 'Calle lluviosa' },
  { id: 'sunset-lake', en: 'Sunset lake', es: 'Lago al atardecer' },
] as const
type Wallpaper = (typeof photos)[number]['id'] | 'plain' | BackgroundId
const defaults = { aesthetic: 'alpine-lake', rain: 'rainy-street', pastel: 'sunset-lake', cozy: 'plain', anime: 'plain' } as const
const photoUrl = (id: string) => `/backgrounds/aesthetic/${id}.webp`

// Chameleon follows the classic home timer, so scenes do not offer it.
const catalog = BACKGROUNDS.filter(item => item.id !== 'adaptive').sort((a, b) => Number(isPremiumBackground(a.id)) - Number(isPremiumBackground(b.id)))

export function useSceneWallpaper(scene: Scene) {
  const key = scene === 'aesthetic' ? 'pomo:aesthetic-wallpaper' : `pomo:wallpaper:${scene}`
  const fallback = defaults[scene]
  const pro = useAppearanceStore(state => state.hasProAccess)
  const [choice, setSelected] = useState<Wallpaper>(fallback)
  const entry = catalog.find(item => item.id === choice)
  const selected = entry && !pro && isPremiumBackground(entry.id) ? fallback : choice
  const background = selected === choice ? entry : undefined
  useLayoutEffect(() => {
    let saved: string | null = null
    try { saved = localStorage.getItem(key) } catch { /* Storage is optional. */ }
    setSelected(photos.find(photo => photo.id === saved)?.id ?? catalog.find(item => item.id === saved)?.id ?? fallback)
  }, [key, fallback])

  function select(id: Wallpaper) {
    setSelected(id)
    try { localStorage.setItem(key, id) } catch { /* Keep the current choice in memory. */ }
  }

  const portrait = selected === 'rainy-street' || selected === 'sunset-lake' ? selected + '-portrait' : selected
  const style = background || selected === 'plain' ? undefined : {
    '--desk-image': `url("${photoUrl(selected)}")`,
    '--desk-portrait': `url("${photoUrl(portrait)}")`,
    '--desk-position': selected === 'desert-dusk' ? '57% center' : selected === 'quiet-coast' ? '54% center' : 'center',
  } as CSSProperties
  return { selected, select, style, background }
}

export default function SceneWallpapers({ scene, selected, select }: {
  scene: Scene
  selected: Wallpaper
  select: (id: Wallpaper) => void
}) {
  const { language } = useI18n()
  const copy = appearanceCopy[language]
  const effect = useAppearanceStore(state => state.timerEffect)
  const rainMotion = useTimerScene(state => state.rain.motion)
  const pro = useAppearanceStore(state => state.hasProAccess)
  const paused = useAppearanceStore(state => state.videoPaused)
  const reduced = useReducedMotionPreference()
  const [paywall, setPaywall] = useState(false)
  const label = language === 'es' ? 'Fondos' : 'Wallpapers'
  const workspace = language === 'es' ? 'Espacio' : 'Workspace'
  const [open, setOpen] = useState<'styles' | 'wallpapers' | null>(null)
  const styleTrigger = useRef<HTMLButtonElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const choices = defaults[scene] === 'plain'
    ? [{ id: 'plain' as const, en: 'Default', es: 'Original' }, ...photos] : photos

  useLayoutEffect(() => {
    if (open !== 'wallpapers') return
    const active = root.current?.querySelector<HTMLElement>('.wallpaper-list [aria-pressed="true"]')
    active?.scrollIntoView({ block: 'nearest' })
  }, [open])

  useEffect(() => {
    if (!open) return
    const dismiss = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(null)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [open])

  function close() {
    setOpen(null)
    const active = open === 'styles' ? styleTrigger : trigger
    active.current?.focus({ preventScroll: true })
  }

  return <div className="scene-wallpapers" ref={root}
    onKeyDown={event => {
      if (open && event.key === 'Escape') {
        event.stopPropagation()
        close()
      }
    }}>
    <button type="button" className="wallpaper-trigger style-trigger" ref={styleTrigger}
      aria-expanded={open === 'styles'} aria-label={`${workspace} · ${sceneLabels[scene]}`}
      onClick={() => setOpen(open === 'styles' ? null : 'styles')}>
      <Layers size={17} /><span>{workspace}</span><ChevronDown size={14} />
    </button>
    {open === 'styles' && <div className="scene-dropdown style-dropdown" role="group" aria-label={workspace}>
      <TimerScenePicker onSelect={close} />
      <TimerEffectPicker reducedMotion={reduced} showHeading
        builtInEffect={scene === 'rain' && rainMotion !== false ? 'rain' : wallpaperEffect(selected)} />
    </div>}
    <button type="button" className="wallpaper-trigger" ref={trigger} aria-expanded={open === 'wallpapers'}
      aria-label={label} title={label} onClick={() => setOpen(open === 'wallpapers' ? null : 'wallpapers')}>
      <ImageIcon size={17} /><span>{label}</span><ChevronDown size={14} />
    </button>
    {open === 'wallpapers' && <div className="scene-dropdown wallpaper-list" role="group" aria-label={label}>
      {choices.map(photo => <button type="button" key={photo.id} aria-label={photo[language]}
        aria-pressed={selected === photo.id} onClick={() => { select(photo.id); close() }}>
        {photo.id !== 'plain' && <Image src={photoUrl(photo.id)} fill sizes="80px" alt="" />}
        {selected === photo.id && <Check size={18} aria-hidden="true" />}
      </button>)}
      {catalog.map(item => {
        const locked = !pro && isPremiumBackground(item.id)
        const active = selected === item.id
        const animated = isAnimatedBackground(item, effect)
        const toggle = active && animated && !reduced
        const hint = locked ? copy.unlockPremium : toggle ? paused ? copy.play : copy.pause : ''
        return <button type="button" key={item.id} aria-label={[copy.names[item.id], hint].filter(Boolean).join(' · ')}
          aria-pressed={active} aria-haspopup={locked ? 'dialog' : undefined}
          onClick={() => {
            if (locked) setPaywall(true)
            else if (toggle) useAppearanceStore.getState().setVideoPaused(!paused)
            else select(item.id)
            close()
          }}>
          {item.kind === 'default' ? <span className="workspace-background-grid" data-background-id={item.id} />
            // eslint-disable-next-line @next/next/no-img-element
            : <img src={item.preview} alt="" loading="lazy" />}
          {locked ? <LockKeyhole aria-hidden="true" /> : toggle && !paused ? <Pause aria-hidden="true" />
            : animated ? <Play aria-hidden="true" /> : active && <Check aria-hidden="true" />}
        </button>
      })}
    </div>}
    {paywall && <PaywallModal feature="appearance" onClose={() => setPaywall(false)} />}
  </div>
}
