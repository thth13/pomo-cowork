import FlipClock from '@/components/seo/FlipClock'
import { seoPages } from '@/lib/seoPages'
import SeoLandingPage, { getSeoMetadata } from '@/components/seo/SeoLandingPage'

export const metadata = getSeoMetadata('flip-clock')

export default function Page() {
  return <SeoLandingPage slug="flip-clock" stage={<FlipClock title={seoPages['flip-clock'].title} />} />
}
