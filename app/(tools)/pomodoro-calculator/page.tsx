import PlannerLandingPage, { getPlannerMetadata } from '@/components/planner/PlannerLandingPage'
import ToolPageWorkspace from '@/components/seo/ToolPageWorkspace'
import { plannerPages } from '@/lib/plannerPages'

const slug = 'pomodoro-calculator'
export const metadata = getPlannerMetadata(slug)

export default function Page() {
  const { stepsHeading, steps } = plannerPages[slug]
  return (
    <ToolPageWorkspace stepsHeading={stepsHeading} steps={steps}>
      <PlannerLandingPage slug={slug} />
    </ToolPageWorkspace>
  )
}
