import { cache } from 'react'
import type { Metadata } from 'next'
import SessionPage from '@/components/groups/SessionPage'
import { getGroup } from '@/lib/groups/server'

export const dynamic = 'force-dynamic'

// Only what everyone may see. The browser asks again with the visitor's own access.
const load = cache((id: string) => getGroup(id, null).catch(error => {
  console.error('Group session page error:', error)
  return null
}))

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  const session = await load(params.id)
  const time = session && new Intl.DateTimeFormat('en-US', {
    month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC',
  }).format(session.plan.startsAt)
  const title = `${session?.title ?? 'Group focus session'} | Pomo Cowork`
  const description = time
    ? `Stop procrastinating. Focus together on ${time} UTC with one shared timer.` : 'Stop procrastinating. Focus together with one shared timer.'
  return { title, description, robots: { index: false }, openGraph: { title, description } }
}

export default async function Page({ params }: { params: { id: string } }) {
  const session = await load(params.id)
  return <SessionPage key={params.id} id={params.id} initial={session && { session, serverNow: Date.now() }} />
}
