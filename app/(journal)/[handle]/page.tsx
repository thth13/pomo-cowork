import Link from 'next/link'
import { notFound } from 'next/navigation'
import { profileData, profileByUsername, pageNumber } from '@/lib/journal/queries'
import { journalMetadata } from '@/lib/journal/metadata'
import { usernameFromHandle } from '@/lib/journal/handles'
import { FeedResult, profileHref, Project } from '@/lib/journal/types'
import { feedPage } from '@/lib/journal/feedApi'
import { json } from '@/lib/journal/server'
import ProfileAchievements from '@/components/achievements/ProfileAchievements'
import { BlogProfileHeader, ProfileFeed, ProfileTabs } from '@/components/journal/BlogProfile'
import { ProjectCard } from '@/components/journal/Cards'
import FocusHeatmap from '@/components/journal/FocusHeatmap'
const feedKinds = { posts: 'all', milestones: 'milestones', media: 'media' } as const
export const dynamic = 'force-dynamic'
type Props = {
  params: {
    handle: string;
  };
  searchParams: {
    tab?: string;
    page?: string;
  };
};
export async function generateMetadata({
  params
}: Props) {
  const username = usernameFromHandle(params.handle)
  if (!username) return {
    robots: {
      index: false
    }
  }
  const user = await profileByUsername(username)
  if (!user) return {
    robots: {
      index: false
    }
  }
  const name = user.displayName || user.username
  return journalMetadata(`${name} (@${user.username}) | Pomo Cowork`, user.description || `Posts, project milestones and focused work by ${name} on Pomo Cowork.`, profileHref(user.username))
}
export default async function ProfilePage({
  params,
  searchParams
}: Props) {
  const username = usernameFromHandle(params.handle)
  if (!username) notFound()
  const tab = ['milestones', 'media', 'projects', 'activity', 'achievements'].includes(searchParams.tab || '') ? searchParams.tab! : 'posts',
    page = pageNumber(searchParams.page)
  const author = await profileByUsername(username)
  if (!author) notFound()
  const kind = tab in feedKinds ? feedKinds[tab as keyof typeof feedKinds] : null
  const [data, feed] = await Promise.all([profileData(username, tab, kind ? 1 : page), kind ? feedPage({ authorId: author.id, kind }) : null])
  if (!data) notFound()
  const { user } = data,
    base = profileHref(user.username)
  return <div className="mb-layout">
    <section className="journal-card mb-panel">
      <BlogProfileHeader user={json(user) as unknown as Parameters<typeof BlogProfileHeader>[0]['user']} stats={data.stats} streak={data.streak} projectCount={data.projectCount} days={data.days} today={new Date().toISOString().slice(0, 10)} />
      <ProfileTabs base={base} tab={tab} />
      {kind && <ProfileFeed userId={user.id} kind={kind} initial={json(feed) as unknown as FeedResult} />}
      {!kind && <div className="mb-profile-section">
        {tab === 'projects' && <>
          {data.projects.map(project => <ProjectCard key={project.id} project={json(project) as unknown as Project} username={user.username} />)}
          {!data.projects.length && <p className="journal-muted">No public projects yet.</p>}
        </>}
        {tab === 'activity' && <>
          <FocusHeatmap days={data.days} />
          <h2>Meaningful moments</h2>
          {!data.activity.length && <p>Project milestones and focus achievements will appear here.</p>}
          <ol className="journal-timeline">
            {data.activity.map(event => <li key={event.id}>
              <time dateTime={event.createdAt.toISOString()}>{event.createdAt.toISOString().slice(0, 10)}</time>
              {event.post ? <Link href={`${base}/posts/${event.post.slug}`}>{event.post.title || 'Milestone'}</Link> : event.project ? <Link href={`${base}/projects/${event.project.slug}`}>
                {event.type === 'PROJECT_COMPLETED' ? 'Completed' : 'Started'}
                {' '}
                {event.project.name}
              </Link> : <span>{event.type === 'FOCUS_HOURS' ? `Reached ${event.value} focus hours` : event.type === 'SESSIONS' ? `Completed ${event.value} focus sessions` : `Reached a ${event.value}-day streak`}</span>}
            </li>)}
          </ol>
        </>}
        {tab === 'achievements' && <ProfileAchievements userId={user.id} />}
        {tab !== 'achievements' && (page > 1 || data.hasMore) && <nav className="journal-pagination" aria-label="Pagination">
          {page > 1 && <Link href={`${base}?tab=${tab}&page=${page - 1}`}>Previous</Link>}
          {data.hasMore && <Link href={`${base}?tab=${tab}&page=${page + 1}`}>Next</Link>}
        </nav>}
      </div>}
    </section>
    <aside className="mb-aside">
      {data.pinned && <ProjectCard project={json(data.pinned) as unknown as Project} username={user.username} pinned latest={data.pinned.milestones[0]?.title} />}
      {tab !== 'achievements' && <ProfileAchievements userId={user.id} />}
    </aside>
  </div>
}
