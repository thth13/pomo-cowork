'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useI18n } from '@/components/I18nProvider'
import { useJournalText } from '@/lib/journal/client'
import { postPeriod } from '@/lib/journal/postContent'
import { Author, Post, focusTime, profileHref } from '@/lib/journal/types'

export function Avatar({ author, size = 42, focusing = false }: { author: Author; size?: number; focusing?: boolean }) {
  const t = useJournalText()
  const name = author.displayName || author.username
  return <Link href={profileHref(author.username)} className="mb-avatar" data-focusing={focusing || undefined} style={{ width: size, height: size }} aria-label={name} title={focusing ? t('Focusing right now', 'Concentrándose ahora') : undefined}>
    {author.avatarUrl ? <Image unoptimized src={author.avatarUrl} width={size} height={size} alt="" loading="lazy" /> : <span aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>}
  </Link>
}

export function RelativeTime({ value }: { value: string }) {
  const { language } = useI18n()
  const t = useJournalText()
  const date = new Date(value)
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000)
  const label = minutes < 1 ? t('now', 'ahora') : minutes < 60 ? `${minutes}m` : minutes < 1440 ? `${Math.floor(minutes / 60)}h` : minutes < 7 * 1440 ? `${Math.floor(minutes / 1440)}d`
    : date.toLocaleDateString(language, { month: 'short', day: 'numeric', ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })
  // Server and browser clocks and time zones differ.
  return <time suppressHydrationWarning dateTime={value} title={date.toLocaleString(language)}>{label}</time>
}

const MARKS = 16

/** The tracked work behind a post: project, focus time and one mark per session. */
export function FocusReceipt({ project, author, seconds, sessions, period, showFocus }: {
  project: Post['project']
  author: Author
  seconds: number
  sessions: number
  period: string
  showFocus: boolean
}) {
  const t = useJournalText()
  const body = <>
    {project && <span className="mb-receipt-project">
      {project.imageUrl ? <Image unoptimized src={project.imageUrl} width={22} height={22} alt="" loading="lazy" /> : <i aria-hidden="true">{project.name.slice(0, 1).toUpperCase()}</i>}
      <strong>{project.name}</strong>
    </span>}
    {showFocus && <span className="mb-receipt-focus">
      <b>{focusTime(seconds)}</b>
      <span className="mb-receipt-detail">
        <span>{period}</span>
        {sessions > 0 && <span className="mb-marks" role="img" aria-label={`${sessions} ${sessions === 1 ? t('session', 'sesión') : t('sessions', 'sesiones')}`}>
          {Array.from({ length: Math.min(sessions, MARKS) }, (_, index) => <i key={index} />)}
          {sessions > MARKS && <em>+{sessions - MARKS}</em>}
        </span>}
      </span>
    </span>}
  </>
  return project?.visibility === 'PUBLIC' ? <Link className="mb-receipt" href={`${profileHref(author.username)}/projects/${project.slug}`}>{body}</Link> : <div className="mb-receipt">{body}</div>
}

export function usePeriodLabel() {
  const { language } = useI18n()
  const t = useJournalText()
  return (post: Pick<Post, 'statsFrom' | 'statsTo'>) => {
    const period = postPeriod(post)
    if (period === 'total' || !post.statsFrom) return t('focused in total', 'de enfoque en total')
    // The stored instant is the author's midnight. Noon keeps their date in every time zone.
    const day = new Date(new Date(post.statsFrom).getTime() + 12 * 3600000).toLocaleDateString(language, { timeZone: 'UTC', month: 'short', day: 'numeric' })
    return period === 'day' ? t(`focused on ${day}`, `de enfoque el ${day}`) : t(`focused, week of ${day}`, `de enfoque, semana del ${day}`)
  }
}
