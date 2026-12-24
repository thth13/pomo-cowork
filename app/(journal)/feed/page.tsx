import { Suspense } from 'react'
import FeedPage from '@/components/journal/FeedPage'
import { JournalLoading } from '@/components/journal/Primitives'
import { privateMetadata } from '@/lib/journal/metadata'
export const metadata = {
  ...privateMetadata,
  title: 'Feed | Pomo Cowork'
}
export default function Page() {
  return <Suspense fallback={<JournalLoading />}><FeedPage /></Suspense>
}
