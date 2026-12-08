import type { Metadata } from 'next'
import VideoSession from './VideoSession'

export const metadata: Metadata = {
  title: 'Private body doubling session | Pomo Cowork',
  description: 'Invite a friend to a private video focus session with an adjustable shared timer.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

export default function Page() {
  return <VideoSession />
}
