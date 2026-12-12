'use client'

import { usePathname, useSelectedLayoutSegment } from 'next/navigation'
import { useEffect, type ReactNode } from 'react'
import { CloudRain, Sunset } from 'lucide-react'
import { GROUP_STUDY_PATHS, localizedSeoPaths } from '@/lib/seoRoutes'
import { sceneForPath } from '@/lib/timerScenes'
import { useTimerScene } from '@/store/useTimerScene'
import { useWorkspaceModeStore } from '@/store/useWorkspaceModeStore'
import HomeLink from '@/components/HomeLink'
import WorkspaceBackground from '@/components/WorkspaceBackground'

export default function ToolsHeader({ children, language }: { children: ReactNode; language: 'en' | 'es' }) {
  const segment = useSelectedLayoutSegment()
  const pathname = usePathname()
  useEffect(() => {
    const scene = sceneForPath(pathname)
    if (scene !== 'aesthetic' && scene !== 'pastel' && scene !== 'rain') return
    useTimerScene.getState().select(scene)
    const workspace = useWorkspaceModeStore.getState()
    if (workspace.mode !== 'timer') workspace.setMode('timer')
  }, [pathname])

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
      <HomeLink className="seo-brand">{wordmark}</HomeLink>
      {children}
    </header>}
  </>
}
