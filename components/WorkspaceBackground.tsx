'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { BACKGROUNDS, isChristmasWindowDesign, PLAY_BACKGROUND_EVENT, type TimerEffect } from '@/lib/appearance'
import ChameleonBackground, { ChameleonVeil } from '@/components/ChameleonBackground'
import { useHomeTimerScene } from '@/hooks/useHomeTimerScene'
import { useAppearanceStore } from '@/store/useAppearanceStore'
import { useReducedMotionPreference } from '@/hooks/useReducedMotionPreference'
import { useSceneryContrast } from '@/hooks/useSceneryContrast'
import { ChristmasDecorations } from '@/components/ChristmasEffects'
import { TimerEffects, WallpaperEffects } from '@/components/TimerEffects'

type Scene = Exclude<(typeof BACKGROUNDS)[number], { kind: 'default' }>

function BackgroundMedia({ scene, effect, visible, reducedMotion, videoPaused, children }: {
  scene: Scene
  effect: TimerEffect | null
  visible: boolean
  reducedMotion: boolean
  videoPaused: boolean
  children?: ReactNode
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const imageRef = useRef<HTMLImageElement>(null)
  useSceneryContrast(imageRef, scene.id)
  const setVideoPaused = useAppearanceStore(state => state.setVideoPaused)
  const setMediaStatus = useAppearanceStore(state => state.setMediaStatus)
  const [failed, setFailed] = useState(false)
  const [posterFailed, setPosterFailed] = useState(false)
  const [imageReady, setImageReady] = useState(false)
  const shouldPlay = scene.kind === 'video' && !videoPaused && !reducedMotion && visible && !failed

  useEffect(() => {
    if (failed || (scene.kind === 'image' && posterFailed)) return
    if (scene.kind === 'video' && !shouldPlay) {
      setMediaStatus(scene.id, posterFailed ? 'error' : 'ready')
      return
    }
    if (scene.kind === 'image' && imageRef.current?.complete && imageRef.current.naturalWidth > 0) {
      setImageReady(true)
      setMediaStatus(scene.id, 'ready')
      return
    }
    if (scene.kind === 'video' && videoRef.current && !videoRef.current.paused && videoRef.current.readyState >= 3) {
      setMediaStatus(scene.id, 'ready')
      return
    }
    setMediaStatus(scene.id, 'loading')
    const timeout = window.setTimeout(() => {
      if (useAppearanceStore.getState().mediaStatus !== 'loading') return
      if (scene.kind === 'video') setFailed(true)
      setMediaStatus(scene.id, 'error')
    }, 20000)
    return () => window.clearTimeout(timeout)
  }, [scene.id, scene.kind, shouldPlay, failed, posterFailed, setMediaStatus])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    let cancelled = false
    if (shouldPlay) {
      video.play().catch(error => {
        if (cancelled || error?.name === 'AbortError') return
        setMediaStatus(scene.id, 'blocked')
      })
    } else {
      video.pause()
    }
    return () => {
      cancelled = true
      video.pause()
    }
  }, [shouldPlay, scene.id, setMediaStatus])

  const retryPlayback = useCallback(() => {
    if (reducedMotion || failed) return
    setVideoPaused(false)
    const video = videoRef.current
    if (!video) return
    // Call play directly during the gesture for browsers that block autoplay.
    video.play().catch(() => {
      if (!video.isConnected) return
      setMediaStatus(scene.id, 'blocked')
    })
  }, [reducedMotion, failed, setVideoPaused, setMediaStatus, scene.id])

  useEffect(() => {
    // A synchronous event preserves the user gesture from the settings dialog.
    window.addEventListener(PLAY_BACKGROUND_EVENT, retryPlayback)
    return () => window.removeEventListener(PLAY_BACKGROUND_EVENT, retryPlayback)
  }, [retryPlayback])

  return (
    <div className="workspace-background" data-background-id={scene.id} aria-hidden="true">
      {!posterFailed && (
        // CDN assets use CORS to allow contrast sampling through canvas.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imageRef}
          crossOrigin="anonymous"
          src={scene.kind === 'video' ? scene.preview : scene.src}
          alt=""
          className="workspace-background-media"
          data-pixel-art={'animation' in scene || undefined}
          onLoad={() => {
            setImageReady(true)
            if (scene.kind === 'image') setMediaStatus(scene.id, 'ready')
          }}
          onError={() => {
            setPosterFailed(true)
            if (scene.kind === 'image' || !shouldPlay) setMediaStatus(scene.id, 'error')
          }}
        />
      )}
      {scene.kind === 'video' && !failed && !reducedMotion && (
        <video
          ref={videoRef}
          src={scene.src}
          poster={posterFailed ? undefined : scene.preview}
          className="workspace-background-media"
          muted
          loop
          playsInline
          preload={shouldPlay ? 'auto' : 'none'}
          tabIndex={-1}
          disablePictureInPicture
          disableRemotePlayback
          onPlaying={() => {
            setMediaStatus(scene.id, 'ready')
          }}
          onError={() => {
            setFailed(true)
            setMediaStatus(scene.id, 'error')
          }}
        />
      )}
      {imageReady && !posterFailed && !reducedMotion && (
        <WallpaperEffects background={scene} effect={effect} paused={videoPaused || !visible} />
      )}
      <div className="workspace-background-wash" />
      {children}
    </div>
  )
}

export default function WorkspaceBackground({ home = false, product = false }: { home?: boolean; product?: boolean }) {
  const scene = useHomeTimerScene()
  return home && scene ? null : <WorkspaceScenery home={home} product={product} />
}

function WorkspaceScenery({ home, product }: { home: boolean; product: boolean }) {
  const backgroundId = useAppearanceStore(state => state.backgroundId)
  const effect = useAppearanceStore(state => product ? null : state.timerEffect)
  const revision = useAppearanceStore(state => state.mediaRevision)
  const windowDesign = useAppearanceStore(state => state.windowDesign)
  const christmasEffects = isChristmasWindowDesign(windowDesign)
  const videoPaused = useAppearanceStore(state => state.videoPaused)
  const reducedMotion = useReducedMotionPreference()
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const update = () => setVisible(document.visibilityState === 'visible')
    update()
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])

  const scene = BACKGROUNDS.find(background => background.id === backgroundId)
  if (!scene) return null
  const christmasSnow = christmasEffects && effect === null
  const decorations = <>
    {!reducedMotion && <TimerEffects effect={christmasSnow ? 'snow' : effect} paused={!visible || (christmasSnow && videoPaused)} />}
    {christmasEffects && <ChristmasDecorations parcel={windowDesign === 'christmas-parcel'} />}
  </>

  if (scene.id === 'adaptive') return <ChameleonBackground home={home}>{decorations}</ChameleonBackground>

  // The Chameleon theme shades a chosen wallpaper during a session.
  const veil = home && windowDesign === 'chameleon' && <ChameleonVeil />

  if (scene.kind === 'default') {
    return <><div className="workspace-background workspace-background-grid" data-background-id={scene.id} aria-hidden="true">
      {christmasEffects && <div className="workspace-background-wash" />}
      {decorations}
    </div>{veil}</>
  }

  return <><BackgroundMedia key={`${scene.id}:${revision}`} scene={scene} effect={effect} visible={visible} reducedMotion={reducedMotion} videoPaused={videoPaused}>
    {decorations}
  </BackgroundMedia>{veil}</>
}
