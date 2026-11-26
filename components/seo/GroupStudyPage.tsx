import ToolPageWorkspace from './ToolPageWorkspace'
import { seoPages } from '@/lib/seoPages'
import { spanishSeoPages } from '@/lib/seoSpanishPages'
import SeoLandingPage from './SeoLandingPage'

export default function GroupStudyPage({ language = 'en' }: { language?: 'en' | 'es' }) {
  const slug = 'group-study-timer'
  const page = language === 'es' ? spanishSeoPages[slug] ?? seoPages[slug] : seoPages[slug]
  return (
    <ToolPageWorkspace stepsHeading={page.stepsHeading} steps={page.steps}>
      <SeoLandingPage slug={slug} language={language} />
    </ToolPageWorkspace>
  )
}
