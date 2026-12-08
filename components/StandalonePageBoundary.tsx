'use client'

import { AppearanceProvider } from '@/components/AppearanceProvider'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import { I18nProvider } from '@/components/I18nProvider'
import { BODY_DOUBLING_VIDEO_PATH } from '@/lib/bodyDoublingPath'
import { isJapaneseSeoPath } from '@/lib/japaneseSeoRoutes'

// Japanese acquisition pages own their local timer and Japanese UI. Do not mount
// account dialogs, translations, coworking timers or widgets on these pages.
export default function StandalonePageBoundary({ children, application }: { children: ReactNode; application: ReactNode }) {
  const pathname = usePathname()
  if (pathname === BODY_DOUBLING_VIDEO_PATH) return <I18nProvider><AppearanceProvider standalone>{children}</AppearanceProvider></I18nProvider>
  return isJapaneseSeoPath(pathname)
    ? <AppearanceProvider standalone>{children}</AppearanceProvider>
    : application
}
