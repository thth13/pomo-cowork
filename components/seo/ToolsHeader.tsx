'use client'

import { useSelectedLayoutSegment } from 'next/navigation'
import type { ReactNode } from 'react'
import { GROUP_STUDY_PATHS } from '@/lib/seoRoutes'

export default function ToolsHeader({ children, language }: { children: ReactNode; language: 'en' | 'es' }) {
  const segment = useSelectedLayoutSegment()
  if (segment === GROUP_STUDY_PATHS[language].split('/').pop() || (language === 'en' && segment === 'pomodoro-calculator')) return null
  return <header className="seo-header">{children}</header>
}
