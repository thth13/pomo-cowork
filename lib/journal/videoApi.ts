import 'server-only'
import { randomUUID } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { del, list } from '@vercel/blob'
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client'
import { prisma } from '@/lib/db'
import { body, JournalError, requireUser } from './server'
import { isVideo, VIDEO_BYTES, videoExtensions, videoFolder } from './media'

const DAILY_VIDEOS = 10

/** Issues a one-file upload permit: the browser sends the video straight to storage. */
export async function videosApi(request: NextRequest) {
  const user = await requireUser(request)
  const token = process.env.BLOB_READ_WRITE_TOKEN
  if (!token) throw new JournalError('Video uploads are not available right now.', 503)
  const data = await body(request)
  const type = typeof data.type === 'string' ? data.type : ''
  const extension = Object.hasOwn(videoExtensions, type) ? videoExtensions[type] : null
  if (!extension) throw new JournalError('Choose an MP4, MOV or WebM video.')
  if (typeof data.size !== 'number' || !(data.size > 0) || data.size > VIDEO_BYTES) throw new JournalError('Choose a video up to 50 MB.')
  const dayAgo = Date.now() - 86400000
  let recent = 0, cursor: string | undefined
  do {
    const page = await list({ prefix: videoFolder(user.id), token, cursor })
    recent += page.blobs.filter(blob => new Date(blob.uploadedAt).getTime() > dayAgo).length
    cursor = page.hasMore ? page.cursor : undefined
  } while (cursor && recent < DAILY_VIDEOS)
  if (recent >= DAILY_VIDEOS) throw new JournalError('Daily video limit reached. Try again tomorrow.', 429)
  const pathname = `${videoFolder(user.id)}${randomUUID()}.${extension}`
  return NextResponse.json({
    pathname,
    token: await generateClientTokenFromReadWriteToken({
      token, pathname,
      allowedContentTypes: [type],
      maximumSizeInBytes: VIDEO_BYTES,
      addRandomSuffix: false,
      validUntil: Date.now() + 30 * 60000,
    }),
  })
}

/** Storage addresses are public, so a video leaves storage with the last post using it. */
export async function deleteUnusedVideos(urls: string[], userId: string) {
  const token = process.env.BLOB_READ_WRITE_TOKEN
  const videos = urls.filter(isVideo)
  if (!videos.length || !token) return
  try {
    const used = await prisma.journalPost.findMany({ where: { authorId: userId, images: { hasSome: videos } }, select: { images: true } })
    const unused = videos.filter(url => !used.some(post => post.images.includes(url)))
    if (unused.length) await del(unused, { token })
  } catch (error) {
    console.error('Failed to delete journal videos', error)
  }
}
