'use client'

import { usePathname } from 'next/navigation'
import { useTimerScene } from '@/store/useTimerScene'
import { useWorkspaceModeStore } from '@/store/useWorkspaceModeStore'

// The saved scene outlives the page. Only apply it to the active home timer,
// including dialogs rendered outside the workspace via portals.
export function useHomeTimerScene() {
  const pathname = usePathname()
  const mode = useWorkspaceModeStore(state => state.mode)
  const scene = useTimerScene(state => state.scene)
  return (pathname === '/' || pathname === '/es') && mode === 'timer' && scene !== 'classic'
    ? scene : null
}
