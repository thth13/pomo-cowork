'use client'

import { usePathname } from 'next/navigation'
import { isFirstVisitScene, sceneForPath } from '@/lib/timerScenes'
import Link from 'next/link'
import type { ComponentProps } from 'react'
import { useI18n } from '@/components/I18nProvider'
import { homeHref } from '@/lib/homeNavigation'

/** Return to the workspace in the current language. Language selectors use explicit URLs. */
export default function HomeLink(props: Omit<ComponentProps<typeof Link>, 'href'>) {
  const { language } = useI18n()
  const scene = sceneForPath(usePathname())
  const home = homeHref(language)
  return <Link {...props} href={scene && !isFirstVisitScene(scene) ? `${home}?scene=${scene}` : home} />
}
