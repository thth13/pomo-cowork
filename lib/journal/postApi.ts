import { randomUUID } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { body, text, flag, choice, date, requireUser, ownProject, ownedImages, JournalError, pageNumber, publicPost, requestId } from './server'
import { postTypes, milestoneTypes, slugify } from './validation'
import { focusStats, weekStart } from './stats'
import { postInclude } from './queries'
import { hydratePosts } from './feedApi'
import { isVideo } from './media'
import { deleteUnusedVideos } from './videoApi'
import { FocusPeriod, focusPeriods, joinQuote, periodEnd, splitQuote } from './postContent'

/** The browser sends its local midnight; accept only the current day or week. */
function periodStart(period: FocusPeriod, value: unknown) {
  if (period === 'total') return undefined
  const from = date(value, period === 'week' ? weekStart() : new Date(new Date().setUTCHours(0, 0, 0, 0)))
  if (Date.now() - from.getTime() > (period === 'day' ? 26 : 8 * 24) * 3600000) throw new JournalError('Choose the current day or week.', 400, 'period')
  return from
}
export async function postsApi(request: NextRequest, id?: string) {
  const user = await requireUser(request)
  const current = id ? await prisma.journalPost.findFirst({
    where: {
      id,
      authorId: user.id
    },
    include: {
      milestone: true
    }
  }) : null
  if (id && !current) throw new JournalError('Update not found.', 404)
  if (request.method === 'GET') {
    if (current) return NextResponse.json({ ...current, ...splitQuote(current.content) })
    const page = pageNumber(request.nextUrl.searchParams.get('page'))
    const posts = await prisma.journalPost.findMany({
      where: {
        authorId: user.id
      },
      include: postInclude,
      orderBy: [{
        createdAt: 'desc'
      }, {
        id: 'desc'
      }],
      take: 21,
      skip: (page - 1) * 20
    })
    return NextResponse.json({
      items: await hydratePosts(posts.slice(0, 20), user.id),
      hasMore: posts.length > 20
    })
  }
  if (request.method === 'DELETE' && id) {
    await prisma.journalPost.delete({
      where: {
        id
      }
    })
    await deleteUnusedVideos(current?.images ?? [], user.id)
    return NextResponse.json({
      success: true
    })
  }
  const data = await body(request)
  const createId = id ? undefined : requestId(data)
  const type = choice(data.type, postTypes, 'UPDATE')
  const projectId = text(data, 'projectId', 100) || null
  const project = projectId ? await ownProject(projectId, user.id) : null
  if (type === 'MILESTONE' && !project) throw new JournalError('Choose a project for this milestone.', 400, 'projectId')
  const title = text(data, 'title', 160, type === 'MILESTONE') || null
  const visibility = choice(data.visibility, (['PUBLIC', 'PRIVATE'] as const), 'PRIVATE')
  const published = flag(data, 'published')
  if (published && visibility === 'PUBLIC' && project?.visibility === 'PRIVATE') throw new JournalError('Make the project public before publishing its update.', 400, 'visibility')
  const images = await ownedImages(data.images, user.id)
  const now = new Date()
  const achievedAt = type === 'MILESTONE' ? date(data.achievedAt) : now
  if (project && achievedAt < project.startedAt && type === 'MILESTONE') throw new JournalError('The milestone date must be on or after the project start date.', 400, 'achievedAt')
  const showFocusStats = flag(data, 'showFocusStats')
  const stored = current ? splitQuote(current.content) : null
  const quoteId = data.quoteId === undefined ? stored?.quoteId ?? null : text(data, 'quoteId', 40) || null
  if (quoteId && quoteId !== stored?.quoteId && !await prisma.journalPost.findFirst({ where: { id: quoteId, ...publicPost }, select: { id: true } })) throw new JournalError('The quoted post is no longer available.', 404, 'quoteId')
  // An attachment can stand on its own; otherwise a post needs words.
  const content = text(data, 'content', 20000, type !== 'MILESTONE' && !images.length && !quoteId && !showFocusStats)
  const storedContent = joinQuote(content, quoteId)
  if (createId && await prisma.journalPost.count({ where: { authorId: user.id, createdAt: { gte: new Date(now.getTime() - 3600000) } } }) >= 30) throw new JournalError('You are posting very quickly. Try again in a little while.', 429)

  const period = data.period === undefined ? null : choice(data.period, focusPeriods, 'total')
  const sameMilestoneDate = type !== 'MILESTONE' || current?.milestone?.achievedAt.getTime() === achievedAt.getTime()
  // Preserve historical snapshots when editing prose; recompute only if the scope changes.
  const sameScope = current && !period && current.type === type && current.projectId === projectId && sameMilestoneDate && current.focusedSecondsSnapshot !== null
  const milestoneEnd = new Date(Math.min(now.getTime(), achievedAt.getTime() + 86400000 - 1))
  let from: Date | undefined
  let to: Date
  if (sameScope) {
    from = current.statsFrom ?? undefined
    to = current.statsTo ?? now
  } else if (period) {
    from = periodStart(period, data.periodFrom)
    to = from && period !== 'total' ? periodEnd(period, from) : milestoneEnd
  } else if (type === 'MILESTONE') {
    to = milestoneEnd
  } else if (current && current.type !== 'MILESTONE' && current.statsTo) {
    from = current.statsFrom ?? undefined
    to = current.statsTo
  } else {
    from = weekStart(date(data.weekStart, now))
    to = new Date(Math.min(now.getTime(), from.getTime() + 7 * 86400000 - 1))
  }
  const stats = sameScope ? {
    seconds: current.focusedSecondsSnapshot ?? 0,
    sessions: current.sessionsSnapshot ?? 0
  } : await focusStats(user.id, projectId ?? undefined, from, to)
  // A milestone always records the whole path to it, whichever period the post shows.
  const milestoneStats = type !== 'MILESTONE' ? null : sameScope && current.milestone ? {
    seconds: current.milestone.focusedSecondsSnapshot,
    sessions: current.milestone.sessionsSnapshot
  } : from ? await focusStats(user.id, projectId ?? undefined, undefined, milestoneEnd) : stats
  const result = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(hashtext(${user.id}))`
    if (createId) {
      const existing = await tx.journalPost.findFirst({
        where: {
          id: createId,
          authorId: user.id
        }
      })
      if (existing) return existing
    }
    const values = {
      projectId,
      type,
      title,
      content: storedContent,
      images,
      important: flag(data, 'important'),
      visibility,
      showFocusStats,
      focusedSecondsSnapshot: Math.round(stats.seconds),
      sessionsSnapshot: stats.sessions,
      statsFrom: from ?? null,
      statsTo: to,
      publishedAt: published ? current?.publishedAt ?? now : null,
      ...(current ? {
        editedAt: now
      } : {})
    }
    const post = current ? await tx.journalPost.update({
      where: {
        id: current.id
      },
      data: values
    }) : await tx.journalPost.create({
      data: {
        ...values,
        id: createId,
        authorId: user.id,
        slug: `${slugify(title || 'update')}-${randomUUID().slice(0, 8)}`
      }
    })
    if (type === 'MILESTONE' && projectId && title && milestoneStats) {
      const milestone = {
        projectId,
        title,
        description: content,
        type: choice(data.milestoneType, milestoneTypes, 'CUSTOM'),
        imageUrl: images.find(item => !isVideo(item)) ?? null,
        achievedAt,
        focusedSecondsSnapshot: Math.round(milestoneStats.seconds),
        sessionsSnapshot: milestoneStats.sessions
      }
      await tx.projectMilestone.upsert({
        where: {
          postId: post.id
        },
        create: {
          ...milestone,
          postId: post.id
        },
        update: milestone
      })
      if (published) await tx.activityEvent.upsert({
        where: {
          userId_key: {
            userId: user.id,
            key: `MILESTONE:${post.id}`
          }
        },
        create: {
          userId: user.id,
          projectId,
          postId: post.id,
          key: `MILESTONE:${post.id}`,
          type: 'MILESTONE',
          createdAt: achievedAt
        },
        update: {
          projectId,
          createdAt: achievedAt
        }
      })
    } else {
      await tx.projectMilestone.deleteMany({
        where: {
          postId: post.id
        }
      })
      await tx.activityEvent.deleteMany({
        where: {
          postId: post.id
        }
      })
    }
    return post
  })
  if (current) await deleteUnusedVideos(current.images.filter(item => !images.includes(item)), user.id)
  const [saved] = await hydratePosts(await prisma.journalPost.findMany({ where: { id: result.id }, include: postInclude }), user.id)
  return NextResponse.json({
    ...saved,
    username: user.username
  })
}
export async function weeklyApi(request: NextRequest) {
  const user = await requireUser(request)
  const projectId = request.nextUrl.searchParams.get('projectId') || undefined
  if (projectId) await ownProject(projectId, user.id)
  const requested = request.nextUrl.searchParams.get('period')
  const from = requested === 'day' || requested === 'week' ? periodStart(requested, request.nextUrl.searchParams.get('from') ?? undefined) : requested === 'total' ? undefined : weekStart()
  const at = request.nextUrl.searchParams.get('at')
  const to = at ? new Date(Math.min(Date.now(), date(at).getTime() + 86400000 - 1)) : new Date()
  return NextResponse.json({
    ...(await focusStats(user.id, projectId, from, to)),
    from: from?.toISOString() ?? null,
    to: to.toISOString()
  })
}
