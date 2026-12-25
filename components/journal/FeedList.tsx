'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowUp } from 'lucide-react'
import { useAuthStore } from '@/store/useAuthStore'
import { journalApi, useJournalText } from '@/lib/journal/client'
import { FeedResult, Post } from '@/lib/journal/types'
import FeedComposer, { FeedComposerHandle } from './FeedComposer'
import FeedPost from './FeedPost'
import './feed.css'

const FRESH_INTERVAL = 60000

/** One timeline: loads by cursor, continues on scroll and owns the optional composer. */
export default function FeedList({ query, initial, composer = false, postedHref, live = false, quoteId, empty }: {
  query: string
  initial?: FeedResult
  composer?: boolean
  /** Where a new post appears when this timeline does not include it. */
  postedHref?: string
  /** Offer posts published after the page opened. */
  live?: boolean
  quoteId?: string | null
  empty: React.ReactNode
}) {
  const t = useJournalText(), router = useRouter()
  const token = useAuthStore(state => state.token), authLoading = useAuthStore(state => state.isLoading)
  const signedIn = useAuthStore(state => Boolean(state.user && !state.user.isAnonymous))
  const [posts, setPosts] = useState<Post[] | null>(() => initial?.items.map(post => ({ ...post, liked: null })) ?? null)
  const [cursor, setCursor] = useState(initial?.nextCursor ?? null)
  const [error, setError] = useState(''), [loadingMore, setLoadingMore] = useState(false)
  const [version, setVersion] = useState(0), [fresh, setFresh] = useState(0)
  const [quote, setQuote] = useState<Post | null>(null)
  const composerRef = useRef<FeedComposerHandle>(null), top = useRef<HTMLDivElement>(null), sentinel = useRef<HTMLDivElement>(null)
  const generation = useRef(0), moreLock = useRef(false), loadedQuery = useRef(initial ? query : null)
  const since = useRef(new Date().toISOString())

  useEffect(() => {
    if (authLoading) return
    let active = true
    generation.current++
    // Keep server-rendered or already visible posts on screen while the same feed refreshes.
    if (loadedQuery.current !== query) setPosts(null)
    setError('')
    setFresh(0)
    moreLock.current = false
    setLoadingMore(false)
    const startedAt = new Date().toISOString()
    journalApi<FeedResult>(`feed?${query}`).then(result => {
      if (!active) return
      loadedQuery.current = query
      since.current = startedAt
      setPosts(result.items)
      setCursor(result.nextCursor)
    }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : 'Request failed')
    })
    return () => { active = false }
  }, [query, token, authLoading, version])

  const loadMore = useCallback(async () => {
    if (!cursor || moreLock.current) return
    moreLock.current = true
    const current = generation.current
    setLoadingMore(true)
    setError('')
    try {
      const result = await journalApi<FeedResult>(`feed?${query}&cursor=${encodeURIComponent(cursor)}`)
      if (current !== generation.current) return
      setPosts(previous => {
        const known = new Set(previous?.map(post => post.id))
        return [...previous ?? [], ...result.items.filter(post => !known.has(post.id))]
      })
      setCursor(result.nextCursor)
    } catch (reason) {
      if (current === generation.current) setError(reason instanceof Error ? reason.message : 'Request failed')
    } finally {
      if (current === generation.current) { moreLock.current = false; setLoadingMore(false) }
    }
  }, [cursor, query])

  useEffect(() => {
    // After a failure only the visible retry button continues, so errors cannot loop.
    if (!cursor || error || !sentinel.current) return
    const observer = new IntersectionObserver(entries => { if (entries[0].isIntersecting) void loadMore() }, { rootMargin: '600px' })
    observer.observe(sentinel.current)
    return () => observer.disconnect()
  }, [cursor, error, loadMore])

  useEffect(() => {
    if (!live) return
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      journalApi<{ count: number }>(`feed/fresh?since=${encodeURIComponent(since.current)}`).then(result => setFresh(result.count)).catch(() => undefined)
    }, FRESH_INTERVAL)
    return () => window.clearInterval(timer)
  }, [live])

  const startQuote = useCallback((post: Post) => {
    setQuote(post)
    top.current?.scrollIntoView({ block: 'center' })
    requestAnimationFrame(() => composerRef.current?.focus())
  }, [])
  useEffect(() => {
    if (!composer || !quoteId) return
    let active = true
    journalApi<FeedResult>(`feed?id=${encodeURIComponent(quoteId)}`).then(result => { if (active && result.items[0]) startQuote(result.items[0]) }).catch(() => undefined)
    return () => { active = false }
  }, [composer, quoteId, startQuote])

  return <div className="mb mb-timeline" ref={top}>
    {composer && <FeedComposer ref={composerRef} quote={quote} onQuote={setQuote} onPosted={post => { if (postedHref) router.push(postedHref); else setPosts(previous => [post, ...previous ?? []]) }} />}
    {fresh > 0 && <button type="button" className="mb-fresh" onClick={() => { setVersion(value => value + 1); top.current?.scrollIntoView({ block: 'start' }) }}><ArrowUp size={15} aria-hidden="true" />{fresh === 1 ? t('1 new post', '1 publicación nueva') : t(`${fresh} new posts`, `${fresh} publicaciones nuevas`)}</button>}
    {posts?.map(post => <FeedPost key={post.id} post={post} onQuote={composer && signedIn ? startQuote : undefined} onDeleted={id => setPosts(previous => previous?.filter(item => item.id !== id) ?? null)} />)}
    {!posts && !error && <div className="mb-skeleton" role="status" aria-label={t('Loading posts', 'Cargando publicaciones')}>{Array.from({ length: 4 }, (_, index) => <div key={index} aria-hidden="true"><i /><span><b /><b /><b /></span></div>)}</div>}
    {error && <div className="mb-state" role="alert"><p>{error}</p><button type="button" className="mb-button mb-button-quiet" onClick={() => posts && cursor ? void loadMore() : setVersion(value => value + 1)}>{t('Try again', 'Reintentar')}</button></div>}
    {posts?.length === 0 && !error && <div className="mb-state">{empty}</div>}
    {cursor && !error && <div className="mb-state" ref={sentinel}><button type="button" className="mb-button mb-button-quiet" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? t('Loading…', 'Cargando…') : t('Show more posts', 'Mostrar más publicaciones')}</button></div>}
  </div>
}
