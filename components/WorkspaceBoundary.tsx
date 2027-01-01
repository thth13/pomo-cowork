'use client'

import { useEffect, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { useWorkspaceSocketConnection } from '@/hooks/useSocket'
import { useTimerStore } from '@/store/useTimerStore'
import ConnectionDebug from '@/components/ConnectionDebug'
import GroupReminder from '@/components/groups/GroupReminder'
import OfflineToast from '@/components/OfflineToast'
import AchievementNotifications from '@/components/achievements/AchievementNotifications'
import WorkspaceAudio from './WorkspaceAudio'
import PersistentTimerProvider from '@/components/PersistentTimerProvider'
import DailyFlowPersistence from './DailyFlowPersistence'

export default function WorkspaceBoundary({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return children
  return <>
    <WorkspaceActivity />
    <AchievementNotifications />
    <WorkspaceAudio><PersistentTimerProvider>{children}</PersistentTimerProvider></WorkspaceAudio>
    <ConnectionDebug />
    <OfflineToast />
    <GroupReminder />
  </>
}

function WorkspaceActivity() {
  useWorkspaceSocketConnection()

  useEffect(() => {
    // Selection belongs to the timer, even when its task window was never opened.
    try {
      const raw = localStorage.getItem('selectedTask')
      const saved = raw ? JSON.parse(raw) : null
      if (saved && typeof saved.id === 'string' && !useTimerStore.getState().selectedTask) {
        useTimerStore.getState().setSelectedTask({
          id: saved.id,
          parentId: typeof saved.parentId === "string" ? saved.parentId : null,
          projectTitle: typeof saved.projectTitle === "string" ? saved.projectTitle : undefined,
          title: typeof saved.title === 'string' ? saved.title : '',
          description: typeof saved.description === 'string' ? saved.description : undefined,
        })
      }
    } catch {
      // Unavailable or invalid storage must not prevent using the timer.
    }
    return useTimerStore.subscribe((state, previous) => {
      if (state.selectedTask === previous.selectedTask) return
      try {
        if (state.selectedTask) localStorage.setItem('selectedTask', JSON.stringify(state.selectedTask))
        else localStorage.removeItem('selectedTask')
      } catch { /* Keep selection in memory when storage is unavailable. */ }
    })
  }, [])

  return <DailyFlowPersistence />
}
