import { notFound } from 'next/navigation'
import { prisma } from '@/lib/db'
import { publicPost, json } from '@/lib/journal/server'
import { postInclude, profileByUsername } from '@/lib/journal/queries'
import { journalMetadata } from '@/lib/journal/metadata'
import { usernameFromHandle } from '@/lib/journal/handles'
import { Post, profileHref } from '@/lib/journal/types'
import FeedPost from '@/components/journal/FeedPost'
import { ProfileBackLink } from '@/components/journal/BlogProfile'
import { hydratePosts } from '@/lib/journal/feedApi'
import { splitQuote } from '@/lib/journal/postContent'
export const dynamic = 'force-dynamic'
type Props = {
  params: {
    handle: string;
    slug: string;
  };
};
async function load(params: Props['params']) {
  const username = usernameFromHandle(params.handle)
  if (!username) return null
  const authorName = username.includes('%') ? (await profileByUsername(username))?.username : username
  if (!authorName) return null
  return prisma.journalPost.findFirst({
    where: {
      slug: params.slug,
      author: {
        username: {
          equals: authorName,
          mode: 'insensitive'
        },
        isAnonymous: false
      },
      ...publicPost
    },
    include: postInclude
  })
}
export async function generateMetadata({
  params
}: Props) {
  const post = await load(params)
  return post ? journalMetadata(`${post.title || splitQuote(post.content).content.replace(/\s+/g, ' ').slice(0, 60) || 'Post'} by ${post.author.displayName || post.author.username} | Pomo Cowork`, splitQuote(post.content).content.slice(0, 155), `${profileHref(post.author.username)}/posts/${post.slug}`, 'article') : {
    robots: {
      index: false
    }
  }
}
export default async function PostPage({
  params
}: Props) {
  const post = await load(params)
  if (!post) notFound()
  const [hydrated] = await hydratePosts([post])
  const name = post.author.displayName || post.author.username
  return <div className="mb-single">
    <h1 className="sr-only">{post.title || `Post by ${name}`}</h1>
    <ProfileBackLink username={post.author.username} name={name} />
    <section className="journal-card mb-panel"><FeedPost full post={json(hydrated) as unknown as Post} /></section>
  </div>
}
