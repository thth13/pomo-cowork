'use client'

import { useSelectedLayoutSegment } from 'next/navigation'
import type { ReactNode } from 'react'
import Link from 'next/link'
import { CloudRain, Sunset } from 'lucide-react'
import { GROUP_STUDY_PATHS, localizedSeoPaths } from '@/lib/seoRoutes'
import HomeLink from '@/components/HomeLink'
import WorkspaceBackground from '@/components/WorkspaceBackground'

export default function ToolsHeader({ children, language }: { children: ReactNode; language: 'en' | 'es' }) {
  const segment = useSelectedLayoutSegment()
  const aestheticSegment = localizedSeoPaths['aesthetic-timer']?.[language].split('/').pop()
  const aesthetic = segment === aestheticSegment
  const DeskIcon = segment === 'aesthetic-study-timer' ? Sunset : segment === 'rain-timer' ? CloudRain : null
  const hideHeader = segment === GROUP_STUDY_PATHS[language].split('/').pop() || (language === 'en' && segment === 'pomodoro-calculator')
  const wordmark = aesthetic
    ? <span className="aesthetic-wordmark">pomo<span aria-hidden="true">.</span></span>
    : <>{DeskIcon && <DeskIcon size={30} strokeWidth={1.5} aria-hidden="true" />}Pomo Cowork</>

  return <>
    {!aesthetic && !DeskIcon && segment !== 'fullscreen-timer' && <WorkspaceBackground />}
    {!hideHeader && <header className={`seo-header${aesthetic ? ' aesthetic-site-header' : ''}`}>
      {language === 'es' ? <Link className="seo-brand" href="/es">{wordmark}</Link> : <HomeLink className="seo-brand">{wordmark}</HomeLink>}
      {children}
    </header>}
  </>
}
