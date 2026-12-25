'use client'

import Image from 'next/image'
import Link from 'next/link'
import HomeLink from '@/components/HomeLink'
import { useI18n } from '@/components/I18nProvider'
import { useJournalQuery, useJournalText } from '@/lib/journal/client'
import { Author, focusTime, profileHref } from '@/lib/journal/types'
import FollowButton from './FollowButton'
import { Avatar } from './PostParts'

interface SidebarData {
  tags: { tag: string; count: number }[]
  people: (Author & { description: string | null; _count: { followers: number } })[]
  focusing: { people: Author[]; count: number }
  projects: { id: string; name: string; slug: string; imageUrl: string | null; author: Author; seconds: number }[]
  week: { today: string; sessions: number; seconds: number; days: { date: string; minutes: number }[] } | null
}

function Week({ week }: { week: NonNullable<SidebarData['week']> }) {
  const t = useJournalText()
  const { language } = useI18n()
  const most = Math.max(...week.days.map(day => day.minutes), 1)
  return <section className="journal-card mb-aside-card">
    <h2>{t('Your week', 'Tu semana')}</h2>
    <p className="mb-week-total"><b>{focusTime(week.seconds)}</b> <span>{week.sessions} {week.sessions === 1 ? t('session', 'sesión') : t('sessions', 'sesiones')}</span></p>
    <ol className="mb-week">{week.days.map(day => {
      const date = new Date(`${day.date}T12:00:00Z`)
      const label = `${date.toLocaleDateString(language, { timeZone: 'UTC', weekday: 'long' })}: ${focusTime(day.minutes * 60)}`
      return <li key={day.date} title={label} aria-current={day.date === week.today ? 'date' : undefined}>
        <span className="sr-only">{label}</span>
        <i aria-hidden="true"><b style={{ height: `${day.minutes ? Math.max(6, day.minutes / most * 100) : 0}%` }} /></i>
        <small aria-hidden="true">{date.toLocaleDateString(language, { timeZone: 'UTC', weekday: 'narrow' })}</small>
      </li>
    })}</ol>
    <p className="mb-aside-links"><Link href="/stats">{t('Statistics', 'Estadísticas')}</Link><Link href="/journal">{t('My posts and drafts', 'Mis publicaciones y borradores')}</Link></p>
  </section>
}

/** Every block is optional: the feed stands on its own when they are empty or fail. */
export default function FeedSidebar() {
  const t = useJournalText()
  const { data } = useJournalQuery<SidebarData>(`feed/sidebar?timezone=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`)
  if (!data) return <aside className="mb mb-aside" />
  const { tags, people, focusing, projects, week } = data
  return <aside className="mb mb-aside" aria-label={t('More from the community', 'Más de la comunidad')}>
    {week && <Week week={week} />}
    <section className="journal-card mb-aside-card">
      <h2>{t('Focusing now', 'En sesión ahora')}</h2>
      {focusing.count > 0 ? <div className="mb-focusing">
        {focusing.people.map(person => <Avatar key={person.id} author={person} size={34} focusing />)}
        {focusing.count > focusing.people.length && <span>+{focusing.count - focusing.people.length}</span>}
      </div> : <p className="mb-muted">{t('Nobody is in a session yet. Be the first.', 'Nadie está en sesión todavía. Empieza tú.')}</p>}
      <HomeLink className="mb-button mb-button-quiet">{focusing.count > 0 ? t('Join with a session', 'Únete con una sesión') : t('Start a session', 'Empezar una sesión')}</HomeLink>
    </section>
    {projects.length > 0 && <section className="journal-card mb-aside-card">
      <h2>{t('Active projects', 'Proyectos activos')}</h2>
      {projects.map(project => <Link className="mb-project" key={project.id} href={`${profileHref(project.author.username)}/projects/${project.slug}`}>
        {project.imageUrl ? <Image unoptimized src={project.imageUrl} width={36} height={36} alt="" loading="lazy" /> : <i aria-hidden="true">{project.name.slice(0, 1).toUpperCase()}</i>}
        <span><strong>{project.name}</strong><small>{project.seconds > 0 ? t(`${focusTime(project.seconds)} in 7 days`, `${focusTime(project.seconds)} en 7 días`) : `@${project.author.username}`}</small></span>
      </Link>)}
      <p className="mb-aside-links"><Link href="/projects/public">{t('All projects', 'Todos los proyectos')}</Link></p>
    </section>}
    {people.length > 0 && <section className="journal-card mb-aside-card"><h2>{t('People to follow', 'Personas a seguir')}</h2>{people.map(person => <div className="mb-person" key={person.id}>
      <Avatar author={person} size={36} />
      <div><Link className="mb-name" href={profileHref(person.username)}>{person.displayName || person.username}</Link>{person.description && <p>{person.description}</p>}</div>
      <FollowButton userId={person.id} count={person._count.followers} />
    </div>)}</section>}
    {tags.length > 0 && <section className="journal-card mb-aside-card"><h2>{t('Popular tags', 'Etiquetas populares')}</h2><ul className="mb-tags">{tags.map(({ tag, count }) => <li key={tag}><Link href={`/feed?tag=${encodeURIComponent(tag)}`}>#{tag}</Link><span>{count}</span></li>)}</ul></section>}
  </aside>
}
