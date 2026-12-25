'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { X } from 'lucide-react'
import { useAuthStore } from '@/store/useAuthStore'
import { useJournalText } from '@/lib/journal/client'
import { validTag } from '@/lib/journal/postContent'
import FeedList from './FeedList'
import FeedSidebar from './FeedSidebar'
import './feed.css'

export default function FeedPage() {
  const t = useJournalText()
  const params = useSearchParams()
  const signedIn = useAuthStore(state => Boolean(state.user && !state.user.isAnonymous))
  const requestedTag = params.get('tag')?.toLowerCase() ?? ''
  const tag = validTag(requestedTag) ? requestedTag : ''
  const requested = params.get('tab')
  const tab = requested === 'milestones' || requested === 'following' && signedIn ? requested : 'all'
  const tabs = [['all', t('For everyone', 'Para todos')], ...(signedIn ? [['following', t('Following', 'Siguiendo')]] : []), ['milestones', t('Milestones', 'Hitos')]]
  const query = tag ? `tag=${encodeURIComponent(tag)}` : tab === 'following' ? 'scope=following' : tab === 'milestones' ? 'kind=milestones' : 'scope=all'
  return <div className="mb-layout">
    <section className="journal-card mb-panel" aria-labelledby="feed-title">
      <h1 id="feed-title" className="sr-only">{t('Feed', 'Novedades')}</h1>
      {tag ? <header className="mb mb-tag-head"><h2>#{tag}</h2><Link className="mb-action" href="/feed" aria-label={t('Clear tag', 'Quitar etiqueta')}><X size={18} aria-hidden="true" /></Link></header>
        : <nav className="mb mb-tabs" aria-label={t('Feed sections', 'Secciones de novedades')}>{tabs.map(([key, label]) => <Link key={key} href={key === 'all' ? '/feed' : `/feed?tab=${key}`} aria-current={tab === key ? 'page' : undefined}>{label}</Link>)}</nav>}
      <FeedList query={query} composer={!tag} postedHref={tab === 'following' ? '/feed' : undefined} live={!tag && tab === 'all'} quoteId={params.get('quote')} empty={tab === 'following' ? <><p>{t('Posts from people and projects you follow will appear here.', 'Aquí verás las publicaciones de las personas y proyectos que sigues.')}</p><Link className="mb-button mb-button-quiet" href="/feed">{t('Find people in the main feed', 'Encuentra personas en las novedades')}</Link></>
        : <p>{tab === 'milestones' ? t('No milestones yet. Attach one to your next post.', 'Aún no hay hitos. Adjunta uno a tu próxima publicación.') : t('Nothing here yet. Write the first post.', 'Aún no hay nada. Escribe la primera publicación.')}</p>} />
    </section>
    <FeedSidebar />
  </div>
}
