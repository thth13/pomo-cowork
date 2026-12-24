'use client'

import { Clock3, Timer } from 'lucide-react'
import { useI18n } from '@/components/I18nProvider'
import { useJournalText } from '@/lib/journal/client'
import Link from 'next/link'
import { Project, Stats, duration, profileHref } from '@/lib/journal/types'
import { JournalImage } from './Primitives'
import { ProjectStatusLabel } from './PublicProjectLabels'
export function FocusStats({
  stats
}: {
  stats: Stats;
}) {
  const t = useJournalText()
  const { language } = useI18n()
  return <dl className="journal-stats">
  <div>
    <dt><Clock3 size={15} aria-hidden="true" />{t('Focus time', 'Tiempo de enfoque')}</dt>
    <dd>{duration(stats.seconds)}</dd>
  </div>
  <div>
    <dt><Timer size={15} aria-hidden="true" />{t('Sessions', 'Sesiones')}</dt>
    <dd>{stats.sessions.toLocaleString(language)}</dd>
  </div>
  </dl>
}
export function ProjectCard({
  project,
  username,
  pinned = false,
  latest
}: {
  project: Project;
  username: string;
  pinned?: boolean;
  latest?: string;
}) {
  return <article className={`journal-card ${pinned ? 'journal-pinned' : ''}`}>
    {pinned && <p className="journal-eyebrow">Pinned project</p>}
    {project.imageUrl && <JournalImage src={project.imageUrl} alt={project.name} />}
    <div className="journal-row">
      <h3><Link href={`${profileHref(username)}/projects/${project.slug}`}>{project.name}</Link></h3>
      <span className="journal-badge"><ProjectStatusLabel status={project.status} /></span>
    </div>
    <p>{project.description}</p>
    <FocusStats stats={project.stats} />
    {latest && <p>
      Latest milestone:
      <strong>{latest}</strong>
    </p>}
    <Link href={`${profileHref(username)}/projects/${project.slug}`}>View project →</Link>
  </article>
}
