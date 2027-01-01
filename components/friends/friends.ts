import type { Action, Contact, FriendsState, Profile } from '@/lib/friends/types'

export async function syncFriends(token: string, full: boolean, action?: Action) {
  const response = await fetch('/api/friends' + (full ? '?full' : ''), {
    method: action ? 'POST' : 'GET', cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: action && JSON.stringify(action), signal: AbortSignal.timeout(30000),
  })
  if (!response.ok) throw new Error(response.status === 409 ? 'stale' : 'error')
  const state: FriendsState = await response.json()
  return { ...state, full, offset: state.serverNow - Date.now() }
}

export type Friend = Contact & { name: string; online: boolean }
export function person(profile: Profile, online: boolean, contact?: Contact): Friend {
  return {
    ...profile, group: 'find', endsAt: 0, week: 0, total: 0, streak: 0, ...contact,
    name: profile.displayName?.trim() || profile.username,
    online: online && !contact?.hidden,
  }
}

export function clock(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000))
  return [Math.floor(seconds / 60), seconds % 60].map(value => String(value).padStart(2, '0')).join(':')
}

export const copy = {
  en: {
    tryFriends: 'Focus Friends', signUp: 'Create an account', guestHint: 'Create a free account to add friends and share a timer with them.',
    viewSession: 'View session', viewResults: 'View results',
    addFriend: 'Add friend', connected: 'You’re friends', incomingRequest: 'Friend request', emptyProfile: 'No friends yet',
    friends: 'Friends', requests: 'Requests', find: 'Find friends', week: 'Together this week',
    active: 'Focusing now', others: 'Other friends', available: 'Available', offline: 'Offline',
    switchTracker: 'When you both press Ready, your tracked time will be saved and the shared timer will start.',
    join: 'Ask to join', invite: 'Invite', back: 'Back', accept: 'Accept', decline: 'Decline', add: 'Add',
    search: 'Search by name or username', suggested: 'People you may know', results: 'Search results',
    noMatches: 'No matches. Try a different name.', noRequests: 'No requests waiting.',
    noFriends: 'Add a friend to share your next session.', sent: 'Sent', pending: 'Request sent',
    added: 'is now your focus friend.', declined: 'Request declined.', removed: 'Friend removed.',
    loading: 'Loading…', retry: 'Retry', error: 'Could not sync Focus Friends.', stale: 'This action is no longer available.',
    unavailable: 'Busy', incoming: 'New invitation', ended: 'This invitation is no longer available.',
    partnerLeft: (name: string) => `${name} left the session`, timerContinues: 'Your timer is still running.',
    left: 'Left the session', waitingVideo: 'Waiting for your friend to turn on video.',
    videoError: 'Video unavailable. Check your camera and connection.', review: 'View invitation',
    taskHint: 'Your partner can see the task you choose.', expires: 'Expires in',
    total: 'All time', streak: 'Shared streak', day: 'day', days: 'days',
    remove: 'Remove friend', removeAsk: 'Remove this friend?', cancel: 'Cancel', with: 'Focus with', duration: 'Session length',
    send: 'Send invite', waiting: 'Waiting for', shared: 'Focusing with', leave: 'Leave session',
    stillFocusing: (name: string) => `You’ll join the running timer as soon as ${name} accepts.`,
    waitInvite: 'The timer starts once you both press Ready.',
    cancelRequest: 'Cancel request', cancelInvite: 'Cancel invite', friend: 'A friend',
    wantsToJoin: 'wants to join you.', wantsToFocus: 'invited you to focus together.',
    switchTimer: 'Accept to share the remaining time. Your timer will keep running.',
    startTimer: 'Join the room and press Ready when you want to start.', timeLeft: 'Time left',
    skip: 'Skip for both', finished: 'Session complete', together: 'together', done: 'Back to timer',
    busy: 'Finish your personal session before starting a shared one.',
    you: 'You', task: 'Choose a task', retryTasks: 'Reload tasks', noTasks: 'No open tasks', rest: 'Break', breaks: 'Breaks', focus: 'Focus',
    restTime: 'Break length', next: 'Next', decrease: 'Decrease', increase: 'Increase',
    ready: 'Ready', preparing: 'Getting ready', readyHint: 'The timer starts when both of you are ready.',
    publicHint: 'Your pair appears in Active Sessions. Only your partner can see your task.',
    projects: 'Projects', noTask: 'No task', pair: 'Focusing together', video: 'Video', videoHint: 'Share your camera when both turn on video',
    focused: 'In focus', remaining: 'Time left together',
    again: 'Invite again', cheer: 'Send a heart', sentHeart: 'Heart sent', reply: 'sent you a heart',
    minutes: 'min', hours: 'h',
  },
  es: {
    tryFriends: 'Focus Friends', signUp: 'Crear una cuenta', guestHint: 'Crea una cuenta gratis para añadir amigos y compartir el temporizador con ellos.',
    viewSession: 'Ver sesión', viewResults: 'Ver resultados',
    addFriend: 'Añadir amigo', connected: 'Ya son amigos', incomingRequest: 'Solicitud de amistad', emptyProfile: 'Sin amigos por ahora',
    friends: 'Amigos', requests: 'Solicitudes', find: 'Buscar amigos', week: 'Juntos esta semana',
    active: 'En concentración', others: 'Otros amigos', available: 'Disponible', offline: 'Sin conexión',
    switchTracker: 'Cuando ambos pulsen «Listo», se guardará tu tiempo y empezará la sesión compartida.',
    join: 'Pedir unirme', invite: 'Invitar', back: 'Volver', accept: 'Aceptar', decline: 'Rechazar', add: 'Añadir',
    search: 'Buscar por nombre o usuario', suggested: 'Personas que quizá conozcas', results: 'Resultados',
    noMatches: 'Sin resultados. Prueba con otro nombre.', noRequests: 'No tienes solicitudes pendientes.',
    noFriends: 'Añade un amigo para compartir tu próxima sesión.', sent: 'Enviadas', pending: 'Solicitud enviada',
    added: 'ahora es tu compañero de concentración.', declined: 'Solicitud rechazada.', removed: 'Amigo eliminado.',
    loading: 'Cargando…', retry: 'Reintentar', error: 'No se pudo sincronizar Focus Friends.', stale: 'Esta acción ya no está disponible.',
    unavailable: 'Ocupado', incoming: 'Nueva invitación', ended: 'Esta invitación ya no está disponible.',
    partnerLeft: (name: string) => `${name} salió de la sesión`, timerContinues: 'Tu temporizador sigue en marcha.',
    left: 'Salió de la sesión', waitingVideo: 'Esperando a que tu amigo active el vídeo.',
    videoError: 'Vídeo no disponible. Comprueba tu cámara y la conexión.', review: 'Ver invitación',
    taskHint: 'Tu compañero puede ver la tarea que elijas.', expires: 'Caduca en',
    total: 'Total', streak: 'Racha juntos', day: 'día', days: 'días',
    remove: 'Eliminar amigo', removeAsk: '¿Eliminar a este amigo?', cancel: 'Cancelar', with: 'Sesión con', duration: 'Duración de la sesión',
    send: 'Enviar invitación', waiting: 'Esperando a', shared: 'En concentración con', leave: 'Salir de la sesión',
    stillFocusing: (name: string) => `Te unirás al temporizador en marcha en cuanto ${name} acepte.`,
    waitInvite: 'El temporizador empieza cuando ambos pulsen «Listo».',
    cancelRequest: 'Cancelar solicitud', cancelInvite: 'Cancelar invitación', friend: 'Un amigo',
    wantsToJoin: 'quiere unirse a tu sesión.', wantsToFocus: 'te invita a una sesión compartida.',
    switchTimer: 'Acepta para compartir el tiempo restante. Tu temporizador seguirá en marcha.',
    startTimer: 'Entra en la sala y pulsa «Listo» cuando quieras empezar.', timeLeft: 'Tiempo restante',
    skip: 'Saltar para ambos', finished: 'Sesión completada', together: 'juntos', done: 'Volver al temporizador',
    busy: 'Termina tu sesión personal antes de empezar una compartida.',
    you: 'Tú', task: 'Elegir tarea', retryTasks: 'Recargar tareas', noTasks: 'Sin tareas pendientes', rest: 'Descanso', breaks: 'Descansos', focus: 'Concentración',
    restTime: 'Duración del descanso', next: 'Siguiente', decrease: 'Reducir', increase: 'Aumentar',
    ready: 'Listo', preparing: 'Preparándose', readyHint: 'El temporizador empieza cuando ambos estén listos.',
    publicHint: 'La pareja aparece en sesiones activas. Solo tu compañero puede ver tu tarea.',
    projects: 'Proyectos', noTask: 'Sin tarea', pair: 'Enfoque en pareja', video: 'Vídeo', videoHint: 'Compartir la cámara cuando ambos activen el vídeo',
    focused: 'En concentración', remaining: 'Tiempo restante juntos',
    again: 'Volver a invitar', cheer: 'Enviar corazón', sentHeart: 'Corazón enviado', reply: 'te envió un corazón',
    minutes: 'min', hours: 'h',
  },
}

export function formatMinutes(minutes: number, language: keyof typeof copy) {
  const t = copy[language]
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return [hours ? `${hours}${t.hours}` : '', rest || !hours ? `${rest} ${t.minutes}` : ''].filter(Boolean).join(' ')
}
