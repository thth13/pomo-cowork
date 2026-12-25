'use client'

import Image from 'next/image'
import Link from 'next/link'
import { ArrowLeft, CalendarDays, Flame, Github, Globe, MapPin, Pencil, Twitter } from 'lucide-react'
import { useI18n } from '@/components/I18nProvider'
import { useAuthStore } from '@/store/useAuthStore'
import { useJournalText } from '@/lib/journal/client'
import { Author, FeedResult, focusTime, profileHref } from '@/lib/journal/types'
import FeedList from './FeedList'
import FollowButton from './FollowButton'
import './feed.css'

const WEEKS = 40
const DAY = 86400000

/** The profile banner is the author's own recent focus history, one square per day. */
function FocusBanner({ days, today }: { days: { date: string; seconds: number }[]; today: string }) {
  const t = useJournalText()
  const byDate = new Map(days.map(day => [day.date, day.seconds]))
  const end = new Date(`${today}T00:00:00Z`).getTime()
  // Finish on Sunday so every column is one Monday-first week.
  const last = end + (7 - (new Date(end).getUTCDay() || 7)) * DAY
  const cells = Array.from({ length: WEEKS * 7 }, (_, index) => {
    const time = last - (WEEKS * 7 - 1 - index) * DAY
    const hours = (byDate.get(new Date(time).toISOString().slice(0, 10)) ?? 0) / 3600
    return time > end ? 'future' : hours === 0 ? 0 : hours < 1 ? 1 : hours < 3 ? 2 : hours < 5 ? 3 : 4
  })
  return <div className="mb-banner" role="img" aria-label={t(`Focus activity over the last ${WEEKS} weeks`, `Actividad de enfoque de las últimas ${WEEKS} semanas`)}>{cells.map((level, index) => <i key={index} data-level={level} />)}</div>
}

export function BlogProfileHeader({ user, stats, streak, projectCount, days, today }: {
  user: Author & { description: string | null; location: string | null; websiteUrl: string | null; githubUrl: string | null; twitterUrl: string | null; createdAt: string; _count: { followers: number; following: number } }
  stats: { seconds: number; sessions: number }
  streak: number
  projectCount: number
  days: { date: string; seconds: number }[]
  today: string
}) {
  const t = useJournalText()
  const { language } = useI18n()
  const own = useAuthStore(state => state.user?.id) === user.id
  const name = user.displayName || user.username
  const links = [[user.websiteUrl, Globe, t('Website', 'Sitio web')], [user.githubUrl, Github, 'GitHub'], [user.twitterUrl, Twitter, 'X']] as const
  return <header className="mb mb-profile">
    <FocusBanner days={days} today={today} />
    <div className="mb-profile-top">
      <span className="mb-avatar mb-profile-avatar">{user.avatarUrl ? <Image unoptimized width={92} height={92} src={user.avatarUrl} alt="" /> : <span aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>}</span>
      <div className="mb-profile-action">{own ? <Link className="mb-button mb-button-quiet" href="/settings/profile"><Pencil size={14} aria-hidden="true" />{t('Edit profile', 'Editar perfil')}</Link> : <FollowButton userId={user.id} count={user._count.followers} />}</div>
    </div>
    <h1>{name}</h1>
    <p className="mb-handle">@{user.username}</p>
    {user.description && <p className="mb-bio">{user.description}</p>}
    <div className="mb-profile-meta">
      {user.location && <span><MapPin size={14} aria-hidden="true" />{user.location}</span>}
      {links.map(([href, Icon, label]) => href && <a key={label} href={href} rel="nofollow ugc noopener noreferrer"><Icon size={14} aria-hidden="true" />{label}</a>)}
      <span><CalendarDays size={14} aria-hidden="true" />{t('Joined', 'Se unió en')} {new Date(user.createdAt).toLocaleDateString(language, { month: 'long', year: 'numeric', timeZone: 'UTC' })}</span>
    </div>
    <dl className="mb-profile-stats">
      <div><dd>{focusTime(stats.seconds)}</dd><dt>{t('focused', 'de enfoque')}</dt></div>
      <div><dd>{stats.sessions.toLocaleString(language)}</dd><dt>{stats.sessions === 1 ? t('session', 'sesión') : t('sessions', 'sesiones')}</dt></div>
      <div><dd><Flame size={15} aria-hidden="true" />{streak}</dd><dt>{t('day streak', 'días de racha')}</dt></div>
      <div><dd>{projectCount}</dd><dt>{projectCount === 1 ? t('project', 'proyecto') : t('projects', 'proyectos')}</dt></div>
      <div><dd>{user._count.following}</dd><dt>{t('following', 'siguiendo')}</dt></div>
      <div><dd>{user._count.followers}</dd><dt>{user._count.followers === 1 ? t('follower', 'seguidor') : t('followers', 'seguidores')}</dt></div>
    </dl>
  </header>
}

export function ProfileTabs({ base, tab }: { base: string; tab: string }) {
  const t = useJournalText()
  const tabs = [['posts', t('Posts', 'Publicaciones')], ['milestones', t('Milestones', 'Hitos')], ['media', t('Media', 'Multimedia')], ['projects', t('Projects', 'Proyectos')], ['activity', t('Activity', 'Actividad')], ['achievements', t('Achievements', 'Logros')]]
  return <nav className="mb mb-tabs" aria-label={t('Profile sections', 'Secciones del perfil')}>{tabs.map(([key, label]) => <Link key={key} scroll={false} href={key === 'posts' ? base : `${base}?tab=${key}`} aria-current={tab === key ? 'page' : undefined}>{label}</Link>)}</nav>
}

/** A person's own timeline. The composer appears only for its owner. */
export function ProfileFeed({ userId, kind = 'all', initial }: { userId: string; kind?: 'all' | 'milestones' | 'media'; initial?: FeedResult }) {
  const t = useJournalText()
  const own = useAuthStore(state => state.user?.id) === userId
  return <FeedList key={`${userId}:${kind}`} query={`author=${encodeURIComponent(userId)}&kind=${kind}`} initial={initial} composer={own && kind === 'all'} empty={<p>{kind === 'milestones' ? t('No milestones yet.', 'Aún no hay hitos.') : kind === 'media' ? t('No photos or videos yet.', 'Aún no hay fotos ni videos.')
    : own ? t('Your microblog starts with one post. What did you work on today?', 'Tu microblog empieza con una publicación. ¿En qué trabajaste hoy?') : t('No posts yet.', 'Aún no hay publicaciones.')}</p>} />
}

export function ProfileBackLink({ username, name }: { username: string; name: string }) {
  const t = useJournalText()
  return <Link className="mb-back" href={profileHref(username)}><ArrowLeft size={16} aria-hidden="true" />{t(`All posts by ${name}`, `Todas las publicaciones de ${name}`)}</Link>
}
