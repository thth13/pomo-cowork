import GroupStudyPage from '@/components/seo/GroupStudyPage'
import { getSeoMetadata } from '@/components/seo/SeoLandingPage'

export const metadata = getSeoMetadata('group-study-timer')

export default function Page() {
  return <GroupStudyPage />
}
