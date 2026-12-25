'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, ImagePlus, Play, X } from 'lucide-react'
import { useJournalText } from '@/lib/journal/client'
import { isVideo } from '@/lib/journal/media'
import { JournalImage } from './Primitives'
import './feed.css'

/** A still first frame; the time fragment makes iOS Safari draw it. */
export function VideoThumb({ src }: { src: string }) {
  return <>
    <video className="mb-video" src={`${src}#t=0.001`} muted playsInline preload="metadata" tabIndex={-1} aria-hidden="true" />
    <span className="mb-play" aria-hidden="true"><Play size={20} fill="currentColor" /></span>
  </>
}

export function DropOverlay({ visible }: { visible: boolean }) {
  const t = useJournalText()
  return visible ? createPortal(<div className="mb-drop" data-i18n-ignore><p><ImagePlus size={24} aria-hidden="true" />{t('Drop photos or video to attach', 'Suelta fotos o videos para adjuntarlos')}</p></div>, document.body) : null
}

function MediaViewer({ media, start, author, onClose }: { media: string[]; start: number; author: string; onClose: () => void }) {
  const t = useJournalText()
  const dialog = useRef<HTMLDialogElement>(null), touch = useRef<number | null>(null)
  const [index, setIndex] = useState(start)
  const src = media[index]
  const move = (step: number) => setIndex(value => (value + step + media.length) % media.length)
  useEffect(() => {
    const element = dialog.current
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    element?.showModal()
    return () => {
      element?.close()
      document.body.style.overflow = overflow
      trigger?.focus({ preventScroll: true })
    }
  }, [])
  return createPortal(<dialog
    ref={dialog} className="mb-viewer" data-i18n-ignore
    aria-label={t(`Photos and video by ${author}`, `Fotos y videos de ${author}`)}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (!(event.target as Element).closest('img, video, button')) onClose() }}
    onKeyDown={event => {
      if (media.length < 2 || event.target instanceof HTMLVideoElement) return
      if (event.key === 'ArrowLeft') move(-1)
      if (event.key === 'ArrowRight') move(1)
    }}
    onTouchStart={event => { touch.current = event.touches.length === 1 ? event.touches[0].clientX : null }}
    onTouchEnd={event => {
      if (touch.current === null || media.length < 2 || event.target instanceof HTMLVideoElement) return
      const distance = event.changedTouches[0].clientX - touch.current
      if (Math.abs(distance) > 50) move(distance > 0 ? -1 : 1)
    }}
  >
    <div className="mb-viewer-stage" key={src}>
      {isVideo(src) ? <video src={src} controls autoPlay playsInline /> : <JournalImage src={src} alt={t(`Image ${index + 1} by ${author}`, `Imagen ${index + 1} de ${author}`)} />}
    </div>
    <button type="button" className="mb-viewer-close" autoFocus aria-label={t('Close', 'Cerrar')} onClick={onClose}><X size={22} aria-hidden="true" /></button>
    {media.length > 1 && <>
      <button type="button" className="mb-viewer-prev" aria-label={t('Previous', 'Anterior')} onClick={() => move(-1)}><ChevronLeft size={26} aria-hidden="true" /></button>
      <button type="button" className="mb-viewer-next" aria-label={t('Next', 'Siguiente')} onClick={() => move(1)}><ChevronRight size={26} aria-hidden="true" /></button>
      <p className="mb-viewer-count" role="status">{index + 1} / {media.length}</p>
    </>}
  </dialog>, document.body)
}

export default function PostMedia({ media, author }: { media: string[]; author: string }) {
  const t = useJournalText()
  const [open, setOpen] = useState<number | null>(null)
  if (!media.length) return null
  return <div className="mb-images" data-count={media.length}>
    {media.map((src, index) => isVideo(src) && media.length === 1
      ? <video key={src} className="mb-video" src={`${src}#t=0.001`} controls playsInline preload="metadata" aria-label={t(`Video by ${author}`, `Video de ${author}`)} />
      : <button key={src} type="button" className="mb-media" aria-label={isVideo(src) ? t(`Play video ${index + 1} by ${author}`, `Reproducir video ${index + 1} de ${author}`) : t(`Open image ${index + 1} by ${author}`, `Abrir imagen ${index + 1} de ${author}`)} onClick={() => setOpen(index)}>
        {isVideo(src) ? <VideoThumb src={src} /> : <JournalImage src={src} alt="" />}
      </button>)}
    {open !== null && <MediaViewer media={media} start={open} author={author} onClose={() => setOpen(null)} />}
  </div>
}
