import type { Metadata } from 'next'
import SessionsPage from '@/components/groups/SessionsPage'
import { SITE_URL } from '@/lib/site'

export const metadata: Metadata = {
  title: 'Group focus sessions | Pomo Cowork',
  description: 'Stop procrastinating. Join the next group focus session: one start time, one shared Pomodoro timer, and people who stay until the end.',
  alternates: { canonical: `${SITE_URL}/sessions` },
}

export default function Page() {
  return <SessionsPage />
}
