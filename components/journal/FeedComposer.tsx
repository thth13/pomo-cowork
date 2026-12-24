'use client'

import Image from 'next/image'
import Link from 'next/link'
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ImagePlus, Trophy, X } from 'lucide-react'
import AuthModal from '@/components/AuthModal'
import { useAuthStore } from '@/store/useAuthStore'
import { journalApi, useJournalMutation, useJournalQuery, useJournalText } from '@/lib/journal/client'
import { FEED_POST_LIMIT, FocusPeriod, localPeriodStart } from '@/lib/journal/postContent'
import { FeedResult, PageResult, Post, Project, Stats, focusTime } from '@/lib/journal/types'
import { Feedback, JournalImage } from './Primitives'
import { QuotedPost } from './FeedPost'

export interface FeedComposerHandle { focus: () => void }
type Period = FocusPeriod | 'none'
const draftKey = (userId: string) => `pomo:feed-draft:v1:${userId}`
const periodQuery = (period: FocusPeriod, projectId: string) => {
  const params = new URLSearchParams({ period })
  if (period !== 'total') params.set('from', localPeriodStart(period).toISOString())
  if (projectId) params.set('projectId', projectId)
  return `weekly?${params}`
}

const FeedComposer = forwardRef<FeedComposerHandle, {
  quote: Post | null
  onQuote: (post: Post | null) => void
  onPosted: (post: Post) => void
}>(function FeedComposer({ quote, onQuote, onPosted }, ref) {
  const t = useJournalText()
  const { user, isLoading } = useAuthStore()
  const [auth, setAuth] = useState(false)
  if (isLoading) return <div className="mb-composer mb-composer-loading" aria-hidden="true" />
  if (!user || user.isAnonymous) return <div className="mb-composer mb-composer-guest">
    <p>{t('Sign in to share what you are working on.', 'Inicia sesión para compartir en qué trabajas.')}</p>
    <button type="button" className="mb-button" onClick={() => setAuth(true)}>{t('Sign in', 'Iniciar sesión')}</button>
    {auth && createPortal(<AuthModal isOpen onClose={() => setAuth(false)} />, document.body)}
  </div>
  return <Composer key={user.id} user={user} handle={ref} quote={quote} onQuote={onQuote} onPosted={onPosted} />
})
export default FeedComposer

function Composer({ user, handle, quote, onQuote, onPosted }: {
  user: { id: string; username: string; avatarUrl?: string | null }
  handle: React.ForwardedRef<FeedComposerHandle>
  quote: Post | null
  onQuote: (post: Post | null) => void
  onPosted: (post: Post) => void
}) {
  const t = useJournalText(), state = useJournalMutation()
  const input = useRef<HTMLTextAreaElement>(null), file = useRef<HTMLInputElement>(null)
  const requestKey = useRef<string>()
  const [text, setText] = useState(''), [restored, setRestored] = useState(false)
  const [active, setActive] = useState(false)
  const [images, setImages] = useState<string[]>([]), [uploading, setUploading] = useState(false), [uploadError, setUploadError] = useState('')
  const [projectId, setProjectId] = useState('')
  const [milestone, setMilestone] = useState<string | null>(null)
  const [period, setPeriod] = useState<Period>('none')
  useImperativeHandle(handle, () => ({ focus: () => { setActive(true); input.current?.focus() } }))

  useEffect(() => {
    try { setText(localStorage.getItem(draftKey(user.id)) || '') } catch { /* Storage can be unavailable. */ }
    setRestored(true)
  }, [user.id])
  useEffect(() => {
    if (!restored) return
    try {
      if (text) localStorage.setItem(draftKey(user.id), text)
      else localStorage.removeItem(draftKey(user.id))
    } catch { /* The draft stays in memory. */ }
  }, [text, restored, user.id])
  useEffect(() => {
    const element = input.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${Math.min(element.scrollHeight, 360)}px`
  }, [text])

  const expanded = active || Boolean(text || images.length || quote)
  const projects = useJournalQuery<PageResult<Pick<Project, 'id' | 'name' | 'visibility'>>>(expanded ? 'projects?picker=all' : null)
  const milestones = useJournalQuery<FeedResult>(milestone !== null && projectId ? `feed?project=${encodeURIComponent(projectId)}&kind=milestones` : null)
  const statsPath = useMemo(() => period === 'none' ? null : periodQuery(period, projectId), [period, projectId])
  const stats = useJournalQuery<Stats>(statsPath)
  const hasFocus = period !== 'none' && Boolean(stats.data && stats.data.seconds > 0)
  const left = FEED_POST_LIMIT - text.length
  const missing = milestone !== null && !milestone.trim()
  const empty = !text.trim() && !images.length && !quote && !hasFocus && !milestone?.trim()
  const blocked = state.busy || uploading || empty || missing || left < 0 || (period !== 'none' && stats.loading)

  const upload = async (files: File[]) => {
    const picked = files.filter(item => item.type.startsWith('image/')).slice(0, 4 - images.length)
    if (!picked.length || uploading) return
    setUploadError('')
    setUploading(true)
    try {
      for (const item of picked) {
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(item.type) || item.size > 2 * 1024 * 1024) throw new Error(t('Choose a PNG, JPEG or WebP image up to 2 MB.', 'Elige una imagen PNG, JPEG o WebP de hasta 2 MB.'))
        const body = new FormData()
        body.append('image', item)
        const { url } = await journalApi<{ url: string }>('images', { method: 'POST', body })
        setImages(previous => [...previous, url].slice(0, 4))
      }
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : t('Upload failed. Try again.', 'No se pudo subir. Inténtalo de nuevo.'))
    } finally {
      setUploading(false)
    }
  }
  const submit = () => {
    if (blocked) return
    void state.run(async () => {
      const post = await journalApi<Post>('posts', {
        method: 'POST',
        body: JSON.stringify({
          requestId: requestKey.current || (requestKey.current = crypto.randomUUID()),
          type: milestone === null ? 'UPDATE' : 'MILESTONE',
          title: milestone ?? '',
          content: text,
          images,
          projectId,
          quoteId: quote?.id ?? '',
          visibility: 'PUBLIC',
          published: true,
          showFocusStats: hasFocus,
          period: period === 'none' ? 'total' : period,
          ...(period === 'day' || period === 'week' ? { periodFrom: localPeriodStart(period).toISOString() } : {}),
        }),
      })
      requestKey.current = undefined
      setText('')
      setImages([])
      setMilestone(null)
      setPeriod('none')
      setActive(false)
      onQuote(null)
      onPosted(post)
    }, t('Posted', 'Publicado'))
  }
  const publicProjects = projects.data?.items.filter(project => project.visibility === 'PUBLIC') ?? []
  const periods: [Period, string][] = [['none', t('No time', 'Sin tiempo')], ['day', t('Today', 'Hoy')], ['week', t('This week', 'Esta semana')], ['total', t('All time', 'Total')]]

  return <form noValidate className="mb-composer" onSubmit={event => { event.preventDefault(); submit() }}>
    <span className="mb-avatar" style={{ width: 42, height: 42 }}>{user.avatarUrl ? <Image unoptimized src={user.avatarUrl} width={42} height={42} alt="" /> : <span aria-hidden="true">{user.username.slice(0, 1).toUpperCase()}</span>}</span>
    <div className="mb-composer-main">
      <textarea
        ref={input} className="mb-composer-input" rows={1} value={text}
        aria-label={t('New post', 'Nueva publicación')} aria-invalid={left < 0}
        placeholder={quote ? t('Add a comment', 'Añade un comentario') : t('What are you working on?', '¿En qué estás trabajando?')}
        onFocus={() => setActive(true)} onChange={event => setText(event.target.value)}
        onPaste={event => { if (event.clipboardData.files.length) { event.preventDefault(); void upload(Array.from(event.clipboardData.files)) } }}
        onKeyDown={event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) { event.preventDefault(); submit() } }}
      />
      {images.length > 0 && <div className="mb-attachments">{images.map((src, index) => <div key={src}>
        <JournalImage src={src} alt={t(`Attached image ${index + 1}`, `Imagen adjunta ${index + 1}`)} />
        <button type="button" className="mb-remove" aria-label={t(`Remove image ${index + 1}`, `Quitar imagen ${index + 1}`)} onClick={() => setImages(images.filter(item => item !== src))}><X size={14} aria-hidden="true" /></button>
      </div>)}</div>}
      {quote && <div className="mb-composer-quote"><QuotedPost post={quote} /><button type="button" className="mb-remove" aria-label={t('Remove quoted post', 'Quitar publicación citada')} onClick={() => onQuote(null)}><X size={14} aria-hidden="true" /></button></div>}
      {expanded && <>
        <div className="mb-attach">
          <select className="mb-select" aria-label={t('Project', 'Proyecto')} value={projectId} disabled={projects.loading} onChange={event => { setProjectId(event.target.value); if (!event.target.value) setMilestone(null) }}>
            <option value="">{projects.loading ? t('Loading projects…', 'Cargando proyectos…') : t('No project', 'Sin proyecto')}</option>
            {projects.data?.items.map(project => <option key={project.id} value={project.id} disabled={project.visibility === 'PRIVATE'}>{project.name}{project.visibility === 'PRIVATE' ? ` (${t('private', 'privado')})` : ''}</option>)}
          </select>
          {projects.data && !publicProjects.length && <Link className="mb-link" href="/projects/public/new">{t('Create a project page', 'Crear página de proyecto')}</Link>}
          {projectId && <button type="button" className="mb-chip" aria-pressed={milestone !== null} onClick={() => { setMilestone(milestone === null ? '' : null); if (milestone === null && period === 'none') setPeriod('total') }}><Trophy size={14} aria-hidden="true" />{t('Milestone', 'Hito')}</button>}
        </div>
        {milestone !== null && <div className="mb-milestone-form">
          <input className="mb-input" maxLength={160} value={milestone} aria-label={t('Milestone title', 'Título del hito')} placeholder={t('What did you reach?', '¿Qué lograste?')} onChange={event => setMilestone(event.target.value)} />
          {Boolean(milestones.data?.items.length) && <select className="mb-select" aria-label={t('Attach an earlier milestone', 'Adjuntar un hito anterior')} value="" onChange={event => {
            const earlier = milestones.data?.items.find(item => item.id === event.target.value)
            if (earlier) { onQuote(earlier); setMilestone(null) }
          }}>
            <option value="">{t('Or attach an earlier one', 'O adjunta uno anterior')}</option>
            {milestones.data?.items.map(item => <option key={item.id} value={item.id}>{item.milestone?.title || item.title}</option>)}
          </select>}
        </div>}
        <div className="mb-period" role="group" aria-label={t('Focus time to attach', 'Tiempo de enfoque para adjuntar')}>
          {periods.map(([value, label]) => <button key={value} type="button" aria-pressed={period === value} onClick={() => setPeriod(value)}>{label}</button>)}
        </div>
        {period !== 'none' && <p className="mb-period-value" role="status">{stats.loading ? t('Counting focus time…', 'Calculando tiempo…') : stats.error ? <>{stats.error} <button type="button" className="mb-more" onClick={stats.reload}>{t('Retry', 'Reintentar')}</button></> : hasFocus && stats.data ? <><b>{focusTime(stats.data.seconds)}</b> · {stats.data.sessions} {stats.data.sessions === 1 ? t('session', 'sesión') : t('sessions', 'sesiones')}</> : t('No focus time tracked here yet, so nothing will be attached.', 'Aún no hay tiempo registrado, no se adjuntará nada.')}</p>}
        <Feedback state={state} />
        {uploadError && <p className="mb-error" role="alert">{uploadError}</p>}
        <div className="mb-composer-foot">
          <input ref={file} type="file" hidden multiple accept="image/png,image/jpeg,image/webp" onChange={event => { const files = Array.from(event.target.files ?? []); event.target.value = ''; void upload(files) }} />
          <button type="button" className="mb-action" disabled={uploading || images.length >= 4} aria-busy={uploading} aria-label={t('Add images', 'Añadir imágenes')} title={t('Add images', 'Añadir imágenes')} onClick={() => file.current?.click()}><ImagePlus size={19} aria-hidden="true" /></button>
          <Link className="mb-link" href={`/journal/compose${projectId ? `?project=${projectId}` : ''}`}>{t('Full editor', 'Editor completo')}</Link>
          {left <= 200 && <span className="mb-count" data-over={left < 0 || undefined}>{left}</span>}
          <button className="mb-button" disabled={blocked}>{state.busy ? t('Posting…', 'Publicando…') : t('Post', 'Publicar')}</button>
        </div>
      </>}
    </div>
  </form>
}
