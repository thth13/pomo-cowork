'use client'

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ChevronDown, Droplets, Headphones, Pause, Volume2 } from 'lucide-react'
import FocusStage from './FocusStage'
import Rainfall from './Rainfall'

function RainAudio() {
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [pending, setPending] = useState(false)
  const [volume, setVolume] = useState(30)
  const [error, setError] = useState('')
  const request = useRef(0)

  useEffect(() => {
    const element = audio.current
    return () => { request.current += 1; element?.pause() }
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
    <audio ref={audio} src="/audio/ambient/rain.mp3" loop preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => { setPlaying(false); setError('Rain could not load. Check your connection and try again.') }} />
    <button type="button" onClick={toggle} disabled={pending} aria-pressed={playing}>
      {playing ? <Pause size={16} fill="currentColor" aria-hidden="true" /> : <Headphones size={18} aria-hidden="true" />}
      {pending ? 'Loading rain…' : playing ? 'Pause rain' : 'Play rain'}
    </button>
    <label>
      <Volume2 size={16} aria-hidden="true" />
      <input type="range" min="0" max="100" value={volume} aria-label="Rain volume" aria-valuetext={`${volume}%`}
        style={{ '--volume': `${volume}%` } as CSSProperties}
        onChange={event => {
          const value = Number(event.target.value)
          setVolume(value)
          if (audio.current) audio.current.volume = value / 100
        }} />
    </label>
    <p role="status">{error}</p>
  </div>
}

export default function RainStage({ children }: { children: ReactNode }) {
  const [motion, setMotion] = useState(false)

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const syncMotion = () => setMotion(!reduced.matches)
    syncMotion()
    reduced.addEventListener('change', syncMotion)
    return () => reduced.removeEventListener('change', syncMotion)
  }, [])

  return <FocusStage presentation="study" backdrop={motion && <Rainfall />} toolbarControls={<>
    <RainAudio />
    <a className="rain-guide-link" href="#study-guide" aria-label="Study guide">
      <span>Study guide</span><ChevronDown size={17} aria-hidden="true" />
    </a>
    <button type="button" className="rain-motion" aria-label="Rain motion" role="switch" aria-checked={motion}
      title={motion ? 'Turn off rain animation' : 'Turn on rain animation'} onClick={() => setMotion(value => !value)}>
      <Droplets size={18} aria-hidden="true" />
      <span>Rain motion</span>
      <i aria-hidden="true" />
    </button>
  </>}>
    {children}
  </FocusStage>
}
