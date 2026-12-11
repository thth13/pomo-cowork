import type { LanguageCode } from '@/lib/i18n/translations'

interface AnnouncementCopy {
  title: string
  description: string
  action: string
}
interface AnnouncementDefinition {
  href: string
  copy: Record<LanguageCode, AnnouncementCopy>
  offer?: {
    days: number
    copy: Record<LanguageCode, Omit<AnnouncementCopy, 'title'> & { success: string; detail: string }>
  }
}

// Publish a definition by inserting its ID into announcements at release time.
export const announcements: Readonly<Partial<Record<string, AnnouncementDefinition>>> = {
  'stats-upgrade': {
    href: '/statistics',
    copy: {
      en: { title: 'Check out the new Stats', description: 'Discover new insights into your focus time.', action: 'Explore Stats' },
      es: { title: 'Descubre las nuevas estadísticas', description: 'Descubre cómo aprovechas tu tiempo de concentración.', action: 'Explorar estadísticas' },
    },
    offer: {
      days: 3,
      copy: {
        en: { description: 'Discover new insights with 3 free days of Premium.', action: 'Claim 3 free days & explore Stats',
          success: "You're Premium for the next 3 days!", detail: 'Enjoy full access to your new focus insights.' },
        es: { description: 'Descubre nuevas tendencias con 3 días gratis de Premium.', action: 'Activar 3 días gratis y explorar estadísticas',
          success: '¡Tienes Premium durante los próximos 3 días!', detail: 'Disfruta de acceso completo a tus nuevas estadísticas.' },
      },
    },
  },
}
