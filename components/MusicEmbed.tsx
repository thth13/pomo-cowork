'use client'

import { useEffect, useRef, useState } from 'react'
import type { MusicPlaylistLink } from '@/lib/musicPlaylistLink'
import styles from './FocusMusicPlayer.module.css'

export type PlayingTrack = { provider: MusicPlaylistLink['provider'] | 'Deep Focus'; title?: string }
export type ReportTrack = (track: PlayingTrack | null) => void

interface SpotifyController {
  addListener(event: 'playback_update', callback: (event: {
    data: { playingURI?: string; isPaused: boolean; isBuffering: boolean }
  }) => void): void
  destroy(): void
}
interface SpotifyApi {
  createController(element: HTMLElement, options: { uri: string; width: string; height: number },
    ready: (controller: SpotifyController) => void): void
}
interface VideoPlayer {
  getVideoData?(): { title?: string }
  destroy(): void
}
interface YouTubeApi {
  Player: new (frame: HTMLIFrameElement, options: { events: {
    onStateChange(event: { data: number; target: VideoPlayer }): void
    onError(): void
  } }) => VideoPlayer
}

const sdkWindow = () => window as Window & {
  onSpotifyIframeApiReady?: (api: SpotifyApi) => void
  onYouTubeIframeAPIReady?: () => void
  YT?: YouTubeApi
}

function loadApi<T>(src: string, register: (ready: (api: T) => void) => void) {
  let pending: Promise<T> | undefined
  return () => {
    pending ??= new Promise<T>((resolve, reject) => {
      register(resolve)
      const script = document.createElement('script')
      script.src = src
      script.onerror = () => {
        pending = undefined
        script.remove()
        reject(new Error('Music API unavailable'))
      }
      document.head.append(script)
    })
    return pending
  }
}

const spotify = loadApi<SpotifyApi>('https://open.spotify.com/embed/iframe-api/v1', ready => {
  sdkWindow().onSpotifyIframeApiReady = ready
})
const youtube = loadApi<YouTubeApi>('https://www.youtube.com/iframe_api', ready => {
  sdkWindow().onYouTubeIframeAPIReady = () => ready(sdkWindow().YT!)
})

export default function MusicEmbed({ link, label, onTrack }: {
  link: MusicPlaylistLink
  label: string
  onTrack: ReportTrack
}) {
  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const { provider, url, embedUrl } = link

  useEffect(() => {
    const container = host.current!
    let disposed = false
    let player: SpotifyController | VideoPlayer | undefined
    let request: AbortController | undefined
    let currentUri: string | undefined
    let title: string | undefined
    let playing = false

    const mount = async () => {
      if (provider === 'Spotify') {
        const api = await spotify()
        if (disposed) return
        const mountPoint = document.createElement('div')
        container.append(mountPoint)
        api.createController(mountPoint, {
          uri: `spotify:playlist:${url.split('/').pop()}`, width: '100%', height: 152,
        }, controller => {
          if (disposed) return controller.destroy()
          player = controller
          controller.addListener('playback_update', ({ data }) => {
            if (disposed) return
            if (data.isPaused) {
              if (playing) onTrack(null)
              playing = false
              return
            }
            if (data.isBuffering || (playing && currentUri === data.playingURI)) return
            playing = true
            if (currentUri !== data.playingURI) {
              currentUri = data.playingURI
              title = undefined
              request?.abort()
              const id = currentUri?.match(/^spotify:track:([a-zA-Z0-9]{22})$/)?.[1]
              if (id) {
                request = new AbortController()
                const { signal } = request
                fetch(`/api/music/spotify?track=${id}`, { signal })
                  .then(response => response.ok ? response.json() : null)
                  .then(result => {
                    if (signal.aborted || !result?.title) return
                    title = result.title
                    if (playing) onTrack({ provider, title })
                  })
                  .catch(() => { /* Keep the provider name. */ })
              }
            }
            onTrack({ provider, title })
          })
        })
      } else {
        const api = await youtube()
        if (disposed) return
        const frame = document.createElement('iframe')
        const src = new URL(embedUrl)
        src.searchParams.set('enablejsapi', '1')
        src.searchParams.set('origin', location.origin)
        frame.src = src.href
        frame.title = label
        frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'
        frame.allowFullscreen = true
        frame.referrerPolicy = 'strict-origin-when-cross-origin'
        container.append(frame)
        player = new api.Player(frame, { events: {
          onStateChange({ data, target }) {
            if (disposed || data === 3) return // Keep the mini player visible while buffering.
            onTrack(data === 1 ? { provider, title: target.getVideoData?.()?.title } : null)
          },
          onError() { if (!disposed) onTrack(null) },
        } })
      }
    }

    mount().catch(() => { if (!disposed) setFailed(true) })
    return () => {
      disposed = true
      request?.abort()
      player?.destroy()
      container.replaceChildren()
      onTrack(null)
    }
  }, [provider, url, embedUrl, onTrack, label])

  return <div className={styles.embedArea} data-provider={provider}>
    <div ref={host} />
    {failed && <a href={url} target="_blank" rel="noreferrer">{label} ↗</a>}
  </div>
}
