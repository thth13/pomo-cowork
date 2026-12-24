'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { MoreHorizontal, Trophy } from 'lucide-react'
import { useAuthStore } from '@/store/useAuthStore'
import { journalApi, useJournalMutation, useJournalText } from '@/lib/journal/client'
import { splitQuote } from '@/lib/journal/postContent'
import { Post, focusTime, postHref, profileHref } from '@/lib/journal/types'
import Markdown from './Markdown'
import PostInteractions from './PostInteractions'
import { DeleteButton, Feedback, JournalImage } from './Primitives'
import { Avatar, FocusReceipt, RelativeTime, usePeriodLabel } from './PostParts'
import './feed.css'

const PREVIEW = 600

export function isPublicPost(post: Post) {
  return post.visibility === 'PUBLIC' && Boolean(post.publishedAt) && (!post.project || post.project.visibility === 'PUBLIC')
}

function Milestone({ post }: { post: Post }) {
  const t = useJournalText()
  if (!post.milestone) return null
  return <div className="mb-milestone">
    <Trophy size={20} strokeWidth={1.7} aria-hidden="true" />
    <div>
      <strong>{post.milestone.title}</strong>
      <span>{post.showFocusStats && post.milestone.focusedSecondsSnapshot > 0 ? t(`Milestone after ${focusTime(post.milestone.focusedSecondsSnapshot)} of focus`, `Hito tras ${focusTime(post.milestone.focusedSecondsSnapshot)} de enfoque`) : t('Milestone', 'Hito')}</span>
    </div>
  </div>
}

export function QuotedPost({ post }: { post: Post }) {
  const t = useJournalText()
  const text = splitQuote(post.content).content
  return <Link className="mb-quote" href={postHref(post)}>
    <span className="mb-quote-head"><strong>{post.author.displayName || post.author.username}</strong> <span>@{post.author.username}</span></span>
    {post.milestone && <span className="mb-quote-milestone"><Trophy size={14} aria-hidden="true" />{post.milestone.title}</span>}
    {!post.milestone && post.title && <strong>{post.title}</strong>}
    {text && <span className="mb-quote-text">{text.slice(0, 240)}{text.length > 240 && '…'}</span>}
    {(post.project || post.showFocusStats) && <span className="mb-quote-meta">{[post.project?.name, post.showFocusStats && post.focusedSecondsSnapshot ? `${focusTime(post.focusedSecondsSnapshot)} ${t('focused', 'de enfoque')}` : null].filter(Boolean).join(' · ')}</span>}
  </Link>
}

function PostMenu({ post, onDeleted }: { post: Post; onDeleted?: (id: string) => void }) {
  const t = useJournalText()
  const state = useJournalMutation()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); trigger.current?.focus() } }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [open])
  return <div className="mb-menu" ref={root}>
    <button ref={trigger} type="button" className="mb-action" aria-label={t('Post options', 'Opciones de la publicación')} aria-expanded={open} onClick={() => setOpen(!open)}><MoreHorizontal size={18} aria-hidden="true" /></button>
    {open && <div className="mb-menu-panel">
      <Link href={`/journal/compose?edit=${post.id}`}>{t('Edit post', 'Editar publicación')}</Link>
      <DeleteButton busy={state.busy} label={t('Delete post', 'Eliminar publicación')} onDelete={() => void state.run(async () => {
        await journalApi(`posts/${post.id}`, { method: 'DELETE' })
        if (onDeleted) onDeleted(post.id)
        else window.location.assign(profileHref(post.author.username))
      }, t('Post deleted', 'Publicación eliminada'))} />
      <Feedback state={state} />
    </div>}
  </div>
}

export default function FeedPost({ post, full = false, onQuote, onDeleted }: {
  post: Post
  full?: boolean
  onQuote?: (post: Post) => void
  onDeleted?: (id: string) => void
}) {
  const t = useJournalText()
  const periodLabel = usePeriodLabel()
  const viewerId = useAuthStore(state => state.user?.id)
  const [expanded, setExpanded] = useState(full)
  const { content, quoteId } = splitQuote(post.content)
  const hasQuote = Boolean(post.quoteId || quoteId)
  const isPublic = isPublicPost(post)
  const long = content.length > PREVIEW
  const url = isPublic ? postHref(post) : `/journal/compose?edit=${post.id}`
  const images = post.images.slice(0, 4)
  const showFocus = post.showFocusStats && Boolean(post.focusedSecondsSnapshot)
  return <article className="mb mb-post" data-full={full || undefined}>
    <Avatar author={post.author} focusing={post.focusing} />
    <div className="mb-post-main">
      <header className="mb-post-head">
        <Link className="mb-name" href={profileHref(post.author.username)}>{post.author.displayName || post.author.username}</Link>
        <span className="mb-handle">@{post.author.username}</span>
        <Link className="mb-time" href={url}><RelativeTime value={post.publishedAt || post.createdAt} /></Link>
        {post.editedAt && post.publishedAt && <span className="mb-handle">{t('edited', 'editado')}</span>}
        {!isPublic && <span className="mb-tag">{post.publishedAt ? t('Private', 'Privado') : t('Draft', 'Borrador')}</span>}
        {post.focusing && <span className="mb-live">{t('Focusing now', 'En sesión')}</span>}
        {viewerId === post.authorId && <PostMenu post={post} onDeleted={onDeleted} />}
      </header>
      {!post.milestone && post.title && <h2 className="mb-title"><Link href={url}>{post.title}</Link></h2>}
      <Milestone post={post} />
      {content && <Markdown content={expanded || !long ? content : `${content.slice(0, PREVIEW).trimEnd()}…`} />}
      {long && !expanded && <button type="button" className="mb-more" onClick={() => setExpanded(true)}>{t('Show more', 'Mostrar más')}</button>}
      {images.length > 0 && <div className="mb-images" data-count={images.length}>{images.map((src, index) => <JournalImage key={src} src={src} alt={t(`Image ${index + 1} by ${post.author.username}`, `Imagen ${index + 1} de ${post.author.username}`)} />)}</div>}
      {(post.project || showFocus) && <FocusReceipt project={post.project} author={post.author} seconds={post.focusedSecondsSnapshot || 0} sessions={post.sessionsSnapshot || 0} period={periodLabel(post)} showFocus={showFocus} />}
      {post.quote ? <QuotedPost post={post.quote} /> : hasQuote && post.quote === null && <p className="mb-quote mb-muted">{t('The quoted post is no longer available.', 'La publicación citada ya no está disponible.')}</p>}
      <PostInteractions post={post} isPublic={isPublic} defaultOpen={full} onQuote={onQuote} />
    </div>
  </article>
}
