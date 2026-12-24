import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { choice, JournalError, publicAuthor, publicPost, viewer } from './server'
import { postInclude } from './queries'
import { extractTags, splitQuote, validTag } from './postContent'

const PAGE = 15
const publicFeed = { AND: [publicPost], author: { isAnonymous: false } } satisfies Prisma.JournalPostWhereInput
const newestFirst = [{ publishedAt: 'desc' }, { id: 'desc' }] satisfies Prisma.JournalPostOrderByWithRelationInput[]
type StoredPost = Prisma.JournalPostGetPayload<{ include: typeof postInclude }>

/** Which of these people have a running, publicly visible focus session. */
async function focusingUsers(userIds: string[]) {
  const sessions = await prisma.pomodoroSession.findMany({
    where: {
      userId: { in: userIds },
      status: 'ACTIVE',
      type: { in: ['WORK', 'TIME_TRACKING'] },
      startedAt: { gte: new Date(Date.now() - 12 * 3600000) },
      OR: [{ projectId: null }, { project: { visibility: 'PUBLIC' } }],
    },
    select: { userId: true, type: true, startedAt: true, duration: true },
  })
  // Abandoned countdowns can stay ACTIVE after they should have ended.
  return new Set(sessions.filter(session => session.type === 'TIME_TRACKING'
    || session.startedAt.getTime() + session.duration * 60000 > Date.now()).map(session => session.userId))
}

/** Adds quoted posts, the viewer's likes and live focus to stored posts in one pass. */
export async function hydratePosts(posts: StoredPost[], viewerId?: string) {
  if (!posts.length) return []
  const parsed = posts.map(post => ({ ...post, ...splitQuote(post.content) }))
  const quoteIds = parsed.flatMap(post => post.quoteId ?? [])
  const [quotes, likes, focusing] = await Promise.all([
    quoteIds.length ? prisma.journalPost.findMany({ where: { ...publicFeed, id: { in: quoteIds } }, include: postInclude }) : [],
    viewerId ? prisma.postReaction.findMany({ where: { userId: viewerId, postId: { in: posts.map(post => post.id) } }, select: { postId: true } }) : [],
    focusingUsers(Array.from(new Set(posts.map(post => post.authorId)))),
  ])
  const quoted = new Map(quotes.map(quote => [quote.id, { ...quote, ...splitQuote(quote.content) }]))
  const liked = new Set(likes.map(like => like.postId))
  return parsed.map(post => ({
    ...post,
    quote: post.quoteId ? quoted.get(post.quoteId) ?? null : null,
    focusing: focusing.has(post.authorId),
    // Unknown on server-rendered pages, where the viewer is not available.
    ...(viewerId ? { liked: liked.has(post.id) } : {}),
  }))
}

async function taggedPostIds(tag: string) {
  if (!validTag(tag)) throw new JournalError('Choose a valid tag.')
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "journal_posts"
    WHERE "visibility" = 'PUBLIC' AND "publishedAt" IS NOT NULL
      AND "content" ~* ${`(^|\\s)#${tag}($|[^[:alnum:]_])`}
    ORDER BY "publishedAt" DESC LIMIT 500`
  return rows.map(row => row.id)
}

function parseCursor(value: string | null): Prisma.JournalPostWhereInput | null {
  if (!value) return null
  const [time, id] = value.split('_')
  const at = new Date(time)
  if (!id || !Number.isFinite(at.getTime())) throw new JournalError('Invalid page.')
  return { OR: [{ publishedAt: { lt: at } }, { publishedAt: at, id: { lt: id } }] }
}

export const feedKinds = ['all', 'milestones', 'media'] as const

export async function feedPage(options: {
  id?: string
  viewerId?: string
  following?: boolean
  authorId?: string
  projectId?: string
  kind?: typeof feedKinds[number]
  tag?: string
  cursor?: string | null
}) {
  const { viewerId, following, authorId, projectId, kind, tag } = options
  const cursor = parseCursor(options.cursor ?? null)
  const where: Prisma.JournalPostWhereInput = {
    ...publicFeed,
    ...(authorId ? { authorId } : {}),
    ...(projectId ? { projectId } : {}),
    ...(kind === 'milestones' ? { type: 'MILESTONE' } : kind === 'media' ? { images: { isEmpty: false } } : {}),
    ...(options.id ? { id: options.id } : {}),
    ...(tag ? { id: { in: await taggedPostIds(tag) } } : {}),
    AND: [
      publicPost,
      ...(cursor ? [cursor] : []),
      ...(following && viewerId ? [{ OR: [
        { authorId: viewerId },
        { author: { followers: { some: { followerId: viewerId } } } },
        { project: { followers: { some: { userId: viewerId } } } },
      ] }] : []),
    ],
  }
  const posts = await prisma.journalPost.findMany({ where, include: postInclude, orderBy: newestFirst, take: PAGE + 1 })
  const visible = posts.slice(0, PAGE)
  const last = visible[visible.length - 1]
  return {
    items: await hydratePosts(visible, viewerId),
    hasMore: posts.length > PAGE,
    nextCursor: posts.length > PAGE && last.publishedAt ? `${last.publishedAt.toISOString()}_${last.id}` : null,
  }
}

export async function feedApi(request: NextRequest) {
  const user = await viewer(request)
  const params = request.nextUrl.searchParams
  const following = params.get('scope') === 'following'
  if (following && !user) throw new JournalError('Sign in to see people you follow.', 401)
  return NextResponse.json(await feedPage({
    id: params.get('id') || undefined,
    viewerId: user?.id,
    following,
    authorId: params.get('author') || undefined,
    projectId: params.get('project') || undefined,
    kind: choice(params.get('kind') ?? undefined, feedKinds, 'all'),
    tag: params.get('tag') || undefined,
    cursor: params.get('cursor'),
  }))
}

/** Number of posts by other people published after the newest one on screen. */
export async function freshPostsApi(request: NextRequest) {
  const user = await viewer(request)
  const since = new Date(request.nextUrl.searchParams.get('since') || '')
  if (!Number.isFinite(since.getTime())) throw new JournalError('Invalid date.')
  return NextResponse.json({
    count: await prisma.journalPost.count({ where: { ...publicFeed, publishedAt: { gt: since }, ...(user ? { authorId: { not: user.id } } : {}) } }),
  })
}

export async function feedSidebarApi(request: NextRequest) {
  const user = await viewer(request)
  const [recent, people] = await Promise.all([
    prisma.journalPost.findMany({
      where: { ...publicFeed, publishedAt: { gte: new Date(Date.now() - 30 * 86400000) } },
      select: { content: true }, orderBy: newestFirst, take: 300,
    }),
    prisma.user.findMany({
      where: {
        isAnonymous: false,
        journalPosts: { some: publicPost },
        ...(user ? { id: { not: user.id }, followers: { none: { followerId: user.id } } } : {}),
      },
      select: { ...publicAuthor, description: true, _count: { select: { followers: true } } },
      orderBy: [{ followers: { _count: 'desc' } }, { id: 'desc' }], take: 4,
    }),
  ])
  const counts = new Map<string, number>()
  for (const post of recent) for (const tag of extractTags(post.content)) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  return NextResponse.json({
    tags: Array.from(counts, ([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)).slice(0, 8),
    people,
  })
}
