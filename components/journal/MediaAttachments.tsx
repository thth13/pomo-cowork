'use client'

import { useEffect, useId, useRef } from 'react'
import { ImagePlus, Upload, X } from 'lucide-react'
import { useJournalText } from '@/lib/journal/client'
import { isVideo, MAX_MEDIA, mediaAccept } from '@/lib/journal/media'
import { useFileDrop, useMediaUpload } from '@/lib/journal/useMediaUpload'
import { JournalImage } from './Primitives'
import { DropOverlay, VideoThumb } from './PostMedia'

/** Photo and video gallery of the full post editor. */
export default function MediaAttachments({ media, onChange, onBusy }: {
  media: string[]
  onChange: (update: (media: string[]) => string[]) => void
  onBusy: (busy: boolean) => void
}) {
  const t = useJournalText()
  const input = useRef<HTMLInputElement>(null), picker = useRef<HTMLButtonElement>(null)
  const helpId = useId()
  const upload = useMediaUpload(media.length, url => onChange(previous => [...previous, url]))
  const busy = upload.status !== null, full = media.length >= MAX_MEDIA
  const dragging = useFileDrop(files => void upload.add(files))
  useEffect(() => onBusy(busy), [busy, onBusy])
  return <div className="journal-image-picker journal-image-picker--gallery">
    <DropOverlay visible={dragging} />
    <input ref={input} className="journal-image-picker-input" type="file" multiple accept={mediaAccept} aria-label={t('Add photos or video', 'Añadir fotos o video')} tabIndex={-1} onChange={event => { const files = Array.from(event.target.files ?? []); event.target.value = ''; void upload.add(files) }} />
    <div className="journal-image-gallery">
      {media.map((src, index) => <div key={src} className="journal-image-picker-frame">
        <div className="journal-image-gallery-preview">{isVideo(src) ? <VideoThumb src={src} /> : <JournalImage src={src} alt={`${t('Attached image', 'Imagen adjunta')} ${index + 1}`} />}</div>
        <button type="button" className="journal-image-picker-remove" disabled={busy} aria-label={`${t('Remove attachment', 'Quitar adjunto')} ${index + 1}`} title={t('Remove attachment', 'Quitar adjunto')} onClick={() => { onChange(previous => previous.filter(item => item !== src)); upload.setError(''); picker.current?.focus() }}><X size={15} aria-hidden="true" /></button>
      </div>)}
      <button ref={picker} type="button" className="journal-image-picker-target" disabled={busy || full} aria-busy={busy} aria-describedby={helpId} onClick={() => input.current?.click()}>
        <span className="journal-image-picker-empty">
          {busy ? <Upload size={26} strokeWidth={1.4} aria-hidden="true" /> : <ImagePlus size={26} strokeWidth={1.4} aria-hidden="true" />}
          <span role="status">{upload.status ?? (full ? t('Limit reached', 'Límite alcanzado') : t('Add or drop photos and video', 'Añade o suelta fotos y video'))}</span>
          <small>{media.length} / {MAX_MEDIA}</small>
        </span>
      </button>
    </div>
    <small id={helpId}>{t('Photos: PNG, JPEG or WebP. Video: MP4, MOV or WebM, up to 50 MB.', 'Fotos: PNG, JPEG o WebP. Video: MP4, MOV o WebM, hasta 50 MB.')}</small>
    {upload.error && <p className="journal-field-error" role="alert">{upload.error}</p>}
  </div>
}
