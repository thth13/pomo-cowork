'use client'

import { useEffect, useRef, useState } from 'react'
import { journalApi, useJournalText } from './client'
import { IMAGE_BYTES, imageTypes, MAX_MEDIA, VIDEO_BYTES, videoExtensions } from './media'

/** Phone photos exceed the image limit, so larger ones are re-encoded as JPEG. */
async function fitImage(file: File): Promise<Blob> {
  if (imageTypes.includes(file.type) && file.size <= IMAGE_BYTES) return file
  const bitmap = await createImageBitmap(file)
  try {
    for (const [side, quality] of [[2560, .88], [2048, .8], [1600, .7]]) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const context = canvas.getContext('2d')
      if (!context) break
      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
      if (blob && blob.size <= IMAGE_BYTES) return blob
    }
  } finally {
    bitmap.close()
  }
  throw new Error()
}

async function uploadVideo(file: File, onProgress: (percent: number) => void) {
  const { pathname, token } = await journalApi<{ pathname: string; token: string }>('videos', { method: 'POST', body: JSON.stringify({ type: file.type, size: file.size }) })
  const { put } = await import('@vercel/blob/client')
  // The storage client throttles progress and can report it after the upload has finished.
  let done = false
  try {
    const { url } = await put(pathname, file, { access: 'public', token, contentType: file.type, onUploadProgress: event => { if (!done) onProgress(Math.round(event.percentage)) } })
    return url
  } finally {
    done = true
  }
}

/** Uploads picked, pasted or dropped files one by one, reporting each finished address. */
export function useMediaUpload(count: number, onAdd: (url: string) => void) {
  const t = useJournalText()
  const lock = useRef(false)
  const [status, setStatus] = useState<string | null>(null), [error, setError] = useState('')
  const add = async (files: File[]) => {
    if (!files.length) return
    if (lock.current) {
      setError(t('Wait for the current upload to finish.', 'Espera a que termine la subida actual.'))
      return
    }
    const supported = files.filter(file => file.type.startsWith('image/') && file.type !== 'image/gif' || file.type in videoExtensions)
    const picked = supported.slice(0, Math.max(0, MAX_MEDIA - count))
    const notes = [
      supported.length < files.length && t('Only photos (PNG, JPEG, WebP) and videos (MP4, MOV, WebM) can be attached.', 'Solo se pueden adjuntar fotos (PNG, JPEG, WebP) y videos (MP4, MOV, WebM).'),
      picked.length < supported.length && t(`A post can have up to ${MAX_MEDIA} photos or videos.`, `Una publicación admite hasta ${MAX_MEDIA} fotos o videos.`),
    ].filter(Boolean)
    setError(notes.join(' '))
    if (!picked.length) return
    lock.current = true
    try {
      for (const [index, file] of Array.from(picked.entries())) {
        const label = picked.length > 1 ? t(`Uploading ${index + 1} of ${picked.length}`, `Subiendo ${index + 1} de ${picked.length}`) : t('Uploading', 'Subiendo')
        setStatus(`${label}…`)
        if (file.type in videoExtensions) {
          if (file.size > VIDEO_BYTES) throw new Error(t('Choose a video up to 50 MB.', 'Elige un video de hasta 50 MB.'))
          onAdd(await uploadVideo(file, percent => setStatus(`${label} · ${percent}%`)))
        } else {
          const body = new FormData()
          body.append('image', await fitImage(file).catch(() => { throw new Error(t('This photo could not be read. Try a PNG or JPEG.', 'No se pudo leer esta foto. Prueba con PNG o JPEG.')) }))
          onAdd((await journalApi<{ url: string }>('images', { method: 'POST', body })).url)
        }
      }
    } catch (reason) {
      setError(reason instanceof Error && reason.message ? reason.message : t('Upload failed. Try again.', 'No se pudo subir. Inténtalo de nuevo.'))
    } finally {
      lock.current = false
      setStatus(null)
    }
  }
  return { add, status, error, setError }
}

/** Accepts files dropped anywhere in the window. Returns whether files are being dragged over it. */
export function useFileDrop(onFiles: (files: File[]) => void) {
  const [dragging, setDragging] = useState(false)
  const handler = useRef(onFiles)
  useEffect(() => { handler.current = onFiles })
  useEffect(() => {
    let timer: number | undefined
    const stop = () => { window.clearTimeout(timer); setDragging(false) }
    const hasFiles = (event: DragEvent) => Boolean(event.dataTransfer?.types.includes('Files'))
    const over = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      setDragging(true)
      // dragover repeats while files stay over the window; dragleave is unreliable between browsers.
      window.clearTimeout(timer)
      timer = window.setTimeout(stop, 600)
    }
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      stop()
      handler.current(Array.from(event.dataTransfer?.files ?? []))
    }
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => { window.clearTimeout(timer); window.removeEventListener('dragover', over); window.removeEventListener('drop', drop) }
  }, [])
  return dragging
}
