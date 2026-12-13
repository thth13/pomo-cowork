'use client'

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ChevronDown, Droplets, Headphones, Pause, Volume2 } from 'lucide-react'
import { useTimerScene } from '@/store/useTimerScene'
import { useAppearanceStore } from '@/store/useAppearanceStore'
import FocusStage from './FocusStage'
import Rainfall from './Rainfall'

// A scene can move between portal targets during client-side navigation.
let player: HTMLAudioElement | undefined
let release: number | undefined

function RainAudio() {
  const audio = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const [pending, setPending] = useState(false)
  const volume = useTimerScene(state => state.rain.volume)
  const [error, setError] = useState('')
  const request = useRef(0)

  useEffect(() => {
    window.clearTimeout(release)
    if (!player) {
      player = new Audio()
      player.loop = true
      player.preload = 'none'
      player.src = '/audio/ambient/rain.mp3'
    }
    const element = player
    audio.current = element
    const sync = () => setPlaying(!element.paused)
    const failed = () => { setPlaying(false); setError('Rain could not load. Check your connection and try again.') }
    sync()
    element.addEventListener('play', sync)
    element.addEventListener('pause', sync)
    element.addEventListener('error', failed)
    return () => {
      request.current += 1
      audio.current = null
      element.removeEventListener('play', sync)
      element.removeEventListener('pause', sync)
      element.removeEventListener('error', failed)
      release = window.setTimeout(() => {
        element.pause()
        player = undefined
      }, 500)
    }
  }, [])

  const toggle = async () => {
    const element = audio.current
    if (!element || pending) return
    if (playing) { element.pause(); return }
    const id = ++request.current
    setPending(true)
    setError('')
    element.volume = volume / 100
    try {
      await element.play()
    } catch {
      if (id === request.current) setError('Rain could not play. Check your connection and try again.')
    } finally {
      if (id === request.current) setPending(false)
    }
  }

  return <div className="rain-audio">
    <button type="button" onClick={toggle} disabled={pending} aria-pressed={playing}>
      {playing ? <Pause size={16} fill="currentColor" aria-hidden="true" /> : <Headphones size={18} aria-hidden="true" />}
      <span>{pending ? 'Loading rain…' : playing ? 'Pause rain' : 'Play rain'}</span>
    </button>
    <label>
      <Volume2 size={16} aria-hidden="true" />
      <input type="range" min="0" max="100" value={volume} aria-label="Rain volume" aria-valuetext={`${volume}%`}
        style={{ '--volume': `${volume}%` } as CSSProperties}
        onChange={event => {
          const value = Number(event.target.value)
          useTimerScene.setState(state => ({ rain: { ...state.rain, volume: value } }))
          if (audio.current) audio.current.volume = value / 100
        }} />
    </label>
    <p role="status">{error}</p>
  </div>
}

export default function RainStage({ children, home, backdrop }: { backdrop?: ReactNode; children: ReactNode; home: boolean }) {
  const [motion, setMotion] = useState(false)
  const showSceneRain = useAppearanceStore(state => !home || state.timerEffect === null)

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const syncMotion = () => setMotion(useTimerScene.getState().rain.motion ?? !reduced.matches)
    syncMotion()
    reduced.addEventListener('change', syncMotion)
    return () => reduced.removeEventListener('change', syncMotion)
  }, [])

  return <FocusStage presentation="study" backdrop={<>{backdrop}{showSceneRain && motion && <Rainfall />}</>} toolbarControls={<>
    <RainAudio />
    {!home && <a className="rain-guide-link" href="#study-guide" aria-label="Study guide">
      <span>Study guide</span><ChevronDown size={17} aria-hidden="true" />
    </a>}
    {showSceneRain && <button type="button" className="rain-motion" aria-label="Rain motion" role="switch" aria-checked={motion}
      title={motion ? 'Turn off rain animation' : 'Turn on rain animation'} onClick={() => {
        useTimerScene.setState(state => ({ rain: { ...state.rain, motion: !motion } }))
        setMotion(!motion)
      }}>
      <Droplets size={18} aria-hidden="true" />
      <span>Rain motion</span>
      <i aria-hidden="true" />
    </button>}
  </>}>
    {children}
  </FocusStage>
}
