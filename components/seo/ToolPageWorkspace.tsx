import type { ReactNode } from 'react'
import HomeWorkspace from '@/components/HomeWorkspace'

export default function ToolPageWorkspace({ stepsHeading, steps, children }: {
  stepsHeading: string
  steps: string[]
  children: ReactNode
}) {
  const overview = (
    <div className="pomodoro-overview">
      <h2>{stepsHeading}</h2>
      <ol>{steps.map(step => <li key={step}>{step}</li>)}</ol>
    </div>
  )
  return <HomeWorkspace overview={overview}>{children}</HomeWorkspace>
}
