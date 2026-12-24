'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { X } from 'lucide-react'
import { useAuthStore } from '@/store/useAuthStore'
import { useJournalQuery, useJournalText } from '@/lib/journal/client'
import { validTag } from '@/lib/journal/postContent'
import { Author, profileHref } from '@/lib/journal/types'
import FeedList from './FeedList'
import FollowButton from './FollowButton'
import { Avatar } from './PostParts'
import './feed.css'

function Sidebar() {
  const t = useJournalText()
  const { data } = useJournalQuery<{
    tags: { tag: string; count: number }[]
    people: (Author & { description: string | null; _count: { followers: number } })[]
  }>('feed/sidebar')
  // Suggestions are optional: the feed stands on its own when they are empty or fail.
  return <aside className="mb mb-aside">
    {Boolean(data?.tags.length) && <section className="journal-card mb-aside-card"><h2>{t('Popular tags', 'Etiquetas populares')}</h2><ul className="mb-tags">{data?.tags.map(({ tag, count }) => <li key={tag}><Link href={`/feed?tag=${encodeURIComponent(tag)}`}>#{tag}</Link><span>{count}</span></li>)}</ul></section>}
    {Boolean(data?.people.length) && <section className="journal-card mb-aside-card"><h2>{t('People to follow', 'Personas a seguir')}</h2>{data?.people.map(person => <div className="mb-person" key={person.id}>
      <Avatar author={person} size={36} />
      <div><Link className="mb-name" href={profileHref(person.username)}>{person.displayName || person.username}</Link>{person.description && <p>{person.description}</p>}</div>
      <FollowButton userId={person.id} count={person._count.followers} />
    </div>)}</section>}
    <p className="mb-aside-links"><Link href="/projects/public">{t('Explore projects', 'Explorar proyectos')}</Link><Link href="/journal">{t('My posts and drafts', 'Mis publicaciones y borradores')}</Link></p>
  </aside>
}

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
      <FeedList query={query} composer={!tag} live={!tag && tab === 'all'} quoteId={params.get('quote')} empty={tab === 'following' ? <><p>{t('Posts from people and projects you follow will appear here.', 'Aquí verás las publicaciones de las personas y proyectos que sigues.')}</p><Link className="mb-button mb-button-quiet" href="/feed">{t('Find people in the main feed', 'Encuentra personas en las novedades')}</Link></>
        : <p>{tab === 'milestones' ? t('No milestones yet. Attach one to your next post.', 'Aún no hay hitos. Adjunta uno a tu próxima publicación.') : t('Nothing here yet. Write the first post.', 'Aún no hay nada. Escribe la primera publicación.')}</p>} />
    </section>
    <Sidebar />
  </div>
}
