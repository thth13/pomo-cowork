'use client'

import Link from 'next/link'
import { createPortal } from 'react-dom'
import { Heart, MessageCircle, Repeat2, Share } from 'lucide-react'
import { useEffect, useState } from 'react'
import AuthModal from '@/components/AuthModal'
import { useAuthStore } from '@/store/useAuthStore'
import { journalApi, useJournalQuery, useJournalMutation, useJournalText } from '@/lib/journal/client'
import { Comment, PageResult, Post, postHref, profileHref } from '@/lib/journal/types'
import { Feedback, DeleteButton, QueryError, JournalLoading } from './Primitives'
import { Avatar, RelativeTime } from './PostParts'

type Support = { supported: boolean; count: number }

export default function PostInteractions({ post, isPublic, defaultOpen = false, onQuote }: {
  post: Post
  isPublic: boolean
  defaultOpen?: boolean
  onQuote?: (post: Post) => void
}) {
  const postId = post.id
  const user = useAuthStore(s => s.user),
    t = useJournalText(),
    state = useJournalMutation(),
    likeState = useJournalMutation()
  const signedIn = Boolean(user && !user.isAnonymous)
  const [likeAnimation, setLikeAnimation] = useState(0)
  const [open, setOpen] = useState(defaultOpen),
    [auth, setAuth] = useState(false),
    [content, setContent] = useState(''),
    [page, setPage] = useState(1),
    [commentCount, setCommentCount] = useState(post._count.comments)
  // Feed responses already contain the viewer's like; only standalone pages ask for it.
  const query = useJournalQuery<Support>(signedIn && post.liked === undefined ? `posts/${postId}/support` : null)
  const [known, setKnown] = useState<Support>({ supported: post.liked ?? false, count: post._count.reactions })
  useEffect(() => setKnown({ supported: post.liked ?? false, count: post._count.reactions }), [post.liked, post._count.reactions])
  useEffect(() => { if (query.data) setKnown(query.data) }, [query.data])
  const waiting = signedIn && (post.liked === null || post.liked === undefined && !query.data)
  const list = useJournalQuery<PageResult<Comment>>(open ? `posts/${postId}/comments?page=${page}` : null)

  const like = () => {
    if (!signedIn) {
      setAuth(true)
      return
    }
    const previous = known
    void likeState.run(async () => {
      const supported = !previous.supported
      setKnown({ supported, count: Math.max(0, previous.count + (supported ? 1 : -1)) })
      if (supported) setLikeAnimation(value => value + 1)
      try {
        setKnown(await journalApi<Support>(`posts/${postId}/support`, { method: supported ? 'PUT' : 'DELETE' }))
      } catch (error) {
        setKnown(previous)
        setLikeAnimation(0)
        throw error
      }
    })
  }
  const share = async () => {
    const url = `${window.location.origin}${postHref(post)}`
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) await navigator.share({ url })
      else {
        await navigator.clipboard.writeText(url)
        window.dispatchEvent(new CustomEvent('journal-feedback', { detail: t('Link copied', 'Enlace copiado') }))
      }
    } catch {
      // Closing the system share sheet is not an error.
    }
  }
  const likeLabel = known.supported ? t('Unlike', 'Ya no me gusta') : t('Like', 'Me gusta')
  const quoteLabel = t('Quote', 'Citar')

  return <div className="mb-interactions">
    <div className="mb-actions">
      <button type="button" className="mb-action" aria-label={`${t('Replies', 'Respuestas')}: ${commentCount}`} title={t('Replies', 'Respuestas')} aria-expanded={open} onClick={() => setOpen(!open)}>
        <MessageCircle size={17} aria-hidden="true" />{commentCount > 0 && commentCount}
      </button>
      {isPublic && (onQuote ? <button type="button" className="mb-action" aria-label={quoteLabel} title={quoteLabel} onClick={() => onQuote(post)}><Repeat2 size={18} aria-hidden="true" /></button>
        : <Link className="mb-action" href={`/feed?quote=${postId}`} aria-label={quoteLabel} title={quoteLabel}><Repeat2 size={18} aria-hidden="true" /></Link>)}
      <button type="button" className="mb-action mb-like" aria-label={`${likeLabel}: ${known.count}`} title={likeLabel} disabled={waiting && !query.error} aria-busy={likeState.busy} aria-pressed={known.supported} onClick={like}>
        <Heart key={likeAnimation} className={likeAnimation > 0 && known.supported ? 'mb-like-pop' : undefined} size={17} aria-hidden="true" fill={known.supported ? 'currentColor' : 'none'} />
        {known.count > 0 && known.count}
      </button>
      {isPublic && <button type="button" className="mb-action" aria-label={t('Share link', 'Compartir enlace')} title={t('Share link', 'Compartir enlace')} onClick={() => void share()}><Share size={16} aria-hidden="true" /></button>}
    </div>
    <Feedback state={likeState} />
    {open && <section className="mb-replies" aria-label={t('Replies', 'Respuestas')}>
      <form noValidate className="mb-reply-form" onSubmit={e => {
        e.preventDefault()
        if (!signedIn) {
          setAuth(true)
          return
        }
        void state.run(async () => {
          await journalApi(`posts/${postId}/comments`, { method: 'POST', body: JSON.stringify({ content }) })
          setCommentCount(value => value + 1)
          setContent('')
          list.reload()
        }, t('Reply posted', 'Respuesta publicada'))
      }}>
        <textarea className="mb-reply-input" aria-label={t('Your reply', 'Tu respuesta')} placeholder={t('Write a reply', 'Escribe una respuesta')} value={content} onChange={e => setContent(e.target.value)} maxLength={2000} rows={content.length > 60 || content.includes('\n') ? 3 : 1} />
        <button className="mb-button" disabled={state.busy || !content.trim()}>{state.busy ? t('Posting…', 'Publicando…') : t('Reply', 'Responder')}</button>
      </form>
      <Feedback state={state} />
      {list.loading ? <JournalLoading /> : list.error ? <QueryError error={list.error} retry={list.reload} /> : <>
        {list.data?.items.length === 0 && <p className="mb-muted">{t('No replies yet.', 'Aún no hay respuestas.')}</p>}
        {list.data?.items.map(comment => <div className="mb-reply" key={comment.id}>
          <Avatar author={comment.author} size={30} />
          <div className="mb-reply-body">
            <p className="mb-reply-head"><Link href={profileHref(comment.author.username)}>{comment.author.displayName || comment.author.username}</Link> <RelativeTime value={comment.createdAt} /></p>
            <p className="mb-reply-text">{comment.content}</p>
            {comment.author.id === user?.id && <DeleteButton busy={state.busy} label={t('Delete reply', 'Eliminar respuesta')} onDelete={() => void state.run(async () => {
              await journalApi(`posts/${postId}/comments/${comment.id}`, { method: 'DELETE' })
              setCommentCount(value => Math.max(0, value - 1))
              if (list.data?.items.length === 1 && page > 1) setPage(page - 1); else list.reload()
            })} />}
          </div>
        </div>)}
        {(page > 1 || list.data?.hasMore) && <div className="mb-pager">
          {page > 1 && <button type="button" className="mb-button mb-button-quiet" onClick={() => setPage(page - 1)}>{t('Previous', 'Anterior')}</button>}
          {list.data?.hasMore && <button type="button" className="mb-button mb-button-quiet" onClick={() => setPage(page + 1)}>{t('Next', 'Siguiente')}</button>}
        </div>}
      </>}
    </section>}
    {/* Themed panels use backdrop filters, which would trap a fixed dialog. */}
    {auth && createPortal(<AuthModal isOpen onClose={() => setAuth(false)} />, document.body)}
  </div>
}
