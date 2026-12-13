export const notificationsCopy = {
  en: {
    title: 'Notifications', caughtUp: 'No unread notifications',
    viewAll: 'View all notifications', unread: 'Unread', read: 'Read',
    markRead: 'Mark as read', loading: 'Loading notifications…', more: 'Load more',
    empty: 'No notifications yet', emptyHint: 'Your invitations, messages and milestones will appear here.',
    error: 'Could not load notifications.', actionError: 'Could not update this notification. Try again.',
    retry: 'Try again', signIn: 'Sign in', signInHint: 'Sign in to see your notifications.',
    expired: 'Your session has expired. Sign in again to continue.',
    accept: 'Accept', decline: 'Decline', openRoom: 'Open room', openProfile: 'View profile', openRecap: 'Open recap',
    working: 'Saving…', room: 'Room', from: 'From',
    types: { FOCUS_FRIEND: 'Focus Friends', PRODUCT_UPDATE: 'Product update', ROOM_INVITE: 'Room invitation', WALL_MESSAGE: 'Wall message', RANK_UP: 'Rank up', MONTHLY_WRAPPED: 'Monthly recap', PREMIUM_GRANTED: 'Premium access' },
    statuses: { PENDING: 'Pending', ACCEPTED: 'Accepted', DECLINED: 'Declined' },
  },
  es: {
    title: 'Notificaciones', caughtUp: 'No hay notificaciones sin leer',
    viewAll: 'Ver todas las notificaciones', unread: 'Sin leer', read: 'Leída',
    markRead: 'Marcar como leída', loading: 'Cargando notificaciones…', more: 'Cargar más',
    empty: 'Todavía no hay notificaciones', emptyHint: 'Tus invitaciones, mensajes y logros aparecerán aquí.',
    error: 'No se pudieron cargar las notificaciones.', actionError: 'No se pudo actualizar esta notificación. Inténtalo de nuevo.',
    retry: 'Reintentar', signIn: 'Iniciar sesión', signInHint: 'Inicia sesión para ver tus notificaciones.',
    expired: 'Tu sesión ha caducado. Inicia sesión de nuevo para continuar.',
    accept: 'Aceptar', decline: 'Rechazar', openRoom: 'Abrir sala', openProfile: 'Ver perfil', openRecap: 'Abrir resumen',
    working: 'Guardando…', room: 'Sala', from: 'De',
    types: { FOCUS_FRIEND: 'Focus Friends', PRODUCT_UPDATE: 'Actualización', ROOM_INVITE: 'Invitación a sala', WALL_MESSAGE: 'Mensaje en el muro', RANK_UP: 'Nuevo rango', MONTHLY_WRAPPED: 'Resumen mensual', PREMIUM_GRANTED: 'Acceso Premium' },
    statuses: { PENDING: 'Pendiente', ACCEPTED: 'Aceptada', DECLINED: 'Rechazada' },
  },
} as const

const friendMessages: Record<string, string> = {
  'Sent you a friend request.': 'Te envió una solicitud de amistad.',
  'Accepted your friend request.': 'Aceptó tu solicitud de amistad.',
  'Started a focus session.': 'Empezó una sesión de concentración.',
  'Invited you to focus together.': 'Te invitó a una sesión compartida.',
  'Asked to join your timer.': 'Pidió unirse a tu sesión.',
  'Declined your invitation.': 'Rechazó tu invitación.',
}

export function friendMessage(message: string, language: string) {
  return language === 'es' ? friendMessages[message] ?? message : message
}
