'use client'

import { createContext, useContext, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { useAmbientSounds, type AmbientMixer } from '@/hooks/useAmbientSounds'
import { premiumProfile, useAuthStore } from '@/store/useAuthStore'
import { hasActiveProAccess } from '@/lib/proAccess'
import { sceneForPath } from '@/lib/timerScenes'

const Mixer = createContext<AmbientMixer | null>(null)

export function useWorkspaceAudio() {
  const mixer = useContext(Mixer)
  if (!mixer) throw new Error('Missing workspace audio provider')
  return mixer
}

export default function WorkspaceAudio({ children }: { children: ReactNode }) {
  const path = usePathname()
  const shared = path === '/' || path === '/es' || sceneForPath(path) === 'aesthetic'
  const pro = useAuthStore(state => hasActiveProAccess(premiumProfile(state)))
  const mixer = useAmbientSounds(pro, shared ? 'workspace' : path)
  return <Mixer.Provider value={mixer}>{children}</Mixer.Provider>
}
