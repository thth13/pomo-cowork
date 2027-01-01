import type { GroupError } from '@/lib/groups/types'
import type { Standing } from '@/lib/groups/schedule'

type ClientError = GroupError | 'server'

const en = {
  first: 'Be the first to join', onlyYou: 'Only you so far', tab: 'Groups', together: 'Focus together',
  title: 'Group sessions', slogan: 'Stop procrastinating.', session: 'Group focus session',
  pitch: 'Bring your own task and work next to others. One start time, one timer, and nothing to manage.',
  intro: 'Work on your own task at the same time as others, on one shared timer.',
  joinNow: 'Join now', joinAt: (time: string) => `Join at ${time}`, countMeIn: 'Count me in', later: 'Later', until: (time: string) => `Until ${time}`, joinSession: 'Join the session', joinRound: (round: number) => `Join from round ${round}`, joining: 'Joining…',
  startsIn: 'starts in',
  joined: (count: number) => count === 1 ? '1 person is in' : `${count} people are in`,
  focusing: (count: number) => count === 1 ? '1 person is focusing' : `${count} people are focusing`,
  youAreIn: (time: string) => `You’re in for ${time}`, callAt: (time: string) => `Keep Pomo open. At ${time} we’ll ask you to press “I’m here”.`,
  doorOpen: 'Ready? Your group is about to start', doorHint: 'Press “I’m here” to take your place',
  started: 'Your group has started', lastCall: 'You can still get in for',
  callBack: 'Your group is waiting', callBackHint: 'Say you’re here, or they go on without you.', open: 'Open the session', openRoom: 'Go to the room', exitRoom: 'Leave the room', placeKept: (time: string) => `Your place is kept. We’ll call you at ${time}.`, inviteHint: 'Only you so far. Send the link to someone you want to focus with.', cancelPlace: 'Cancel my place', backToList: 'Back to sessions',
  here: 'I’m here', all: 'All sessions',
  timerStops: 'Your current timer stops and its time is saved.',
  checkInBy: (time: string) => `Press by ${time}, or the group goes on without you.`,
  round: (round: number, rounds: number) => `Round ${round} of ${rounds}`, focus: 'Focus', rest: 'Break', waiting: 'Starts in', complete: 'Session complete',
  goal: 'Group goal', autoGoal: 'If everyone stays, the group reaches', goalOf: (done: string, goal: string) => `${done} of ${goal}`,
  goalReached: 'Goal reached', groupFocused: (time: string) => `The group focused ${time}`, youFocused: (time: string) => `You focused ${time}`,
  peopleCount: (count: number) => `${count} people`, met: (count: number, name: string) => `${count} sessions together with ${name}`, joinNext: (time: string) => `Join the next one at ${time}`,
  stats: {
    title: 'Together', caption: 'Your focus in group sessions.', time: 'Focused in groups', sessions: 'Sessions', people: 'People beside you',
    recent: 'Latest sessions', key: 'Each dot is a person. The red one is you.', alone: 'You were on your own', company: (count: number) => count === 1 ? '1 person with you' : `${count} people with you`,
    more: (count: number) => `+${count} more`, companions: 'Most time together', times: (count: number) => count === 1 ? '1 session' : `${count} sessions`,
    days: (group: string, other: string) => `On days with a group you focus ${group} on average, on other days ${other}.`,
    empty: 'After your first group session you’ll see who you focused with and for how long.', find: 'See group sessions', error: 'Could not load your group statistics.', loading: 'Loading…',
  },
  done: 'Done', leave: 'Leave the session', leaveAsk: 'You can’t come back to this session. Leave anyway?', leaveYes: 'Leave', stay: 'Stay',
  noTask: 'Task not set yet',
  whoIsComing: 'Who’s coming', whoIsHere: 'In the session', empty: 'Nobody yet. Take the first seat and others will follow.', host: 'Host', you: 'You', guest: 'Guest',
  share: 'Copy link', copied: 'Link copied', calendar: 'Add to calendar', room: 'Room', official: 'Hosted by Pomo',
  rulesTitle: 'How it works',
  rules: [
    ['Come on time', 'From 5 minutes before the start, press “I’m here”. You have until 10 minutes after it.'],
    ['Share one timer', 'Focus rounds and breaks start and end for everyone at the same moment.'],
    ['Stay as long as you like', 'Nothing more to confirm. Close the page or leave, and the group goes on.'],
  ],
  over: 'This session is over', tooLate: 'It’s too late to join this one', next: 'See the next session', missing: 'This session doesn’t exist or isn’t open to you.',
  leftHint: 'You left this session. Your focus time is saved.', missedHint: 'You signed up but didn’t come.',
  plan: 'Create a session', planHint: 'Pick a time and get a link to share.', upcoming: 'Coming up', yours: 'Your sessions', none: 'Nothing is planned yet. Create a session and invite someone with the link.',
  name: 'Name', namePlaceholder: 'Name, if you like', when: 'Start', day: 'Day', earlier: '5 minutes earlier', later5: '5 minutes later', inTime: (time: string) => `in ${time}`,
  roundsOf: (rounds: number, minutes: number) => `${rounds} rounds of ${minutes} min`,
  create: 'Create session', creating: 'Creating…', cancelSession: 'Cancel session', cancelAsk: 'Cancel this session for everyone?', keep: 'Keep it',
  publicHint: 'Anyone on Pomo can join this session.', roomHint: (room: string) => `People who can open ${room} can join this session.`,
  invalidTime: 'Choose a time in the next 14 days.',
  loading: 'Loading sessions…', loadError: 'Could not load group sessions.', retry: 'Try again', today: 'today', tomorrow: 'tomorrow',
  notifyDoor: 'Your group focus session starts in 5 minutes. Open Pomo and press “I’m here”.', notifyFocus: 'Focus time. Your group has started.',
  notifyRest: 'Time for a break.', notifyComplete: 'Session complete. Well done!', notifyCheck: 'Your group is waiting. Say you’re here.',
  days: 'd', hours: 'h', minutes: 'min', liveNow: 'Focusing together', signup: 'Sign up to plan your own session.',
  standing: { waiting: 'Coming', in: 'Focusing', finished: 'Finished', left: 'Left', missed: 'Didn’t come' } satisfies Record<Standing, string>,
  ready: 'Ready', fromRound: (round: number) => `From round ${round}`,
  errors: {
    closed: 'You can’t join this session any more.', busy: 'You’re already in another session at that time.', full: 'This session is full.',
    invalid: 'Check the details and try again.', language: 'Please choose different words.', limit: 'You already host 5 sessions. Finish one first.',
    signin: 'Log in to continue.', missing: 'This session is no longer available.', server: 'Something went wrong. Try again.',
  } satisfies Record<ClientError, string>,
}

const es: typeof en = {
  first: 'Sé la primera persona en unirte', onlyYou: 'De momento, solo tú', tab: 'Grupos', together: 'Concentrarse juntos',
  title: 'Sesiones en grupo', slogan: 'Deja de procrastinar.', session: 'Sesión de concentración en grupo',
  pitch: 'Trae tu propia tarea y trabaja junto a otros. Una hora de inicio, un solo temporizador, y nada que gestionar.',
  intro: 'Trabaja en tu propia tarea a la vez que otros, con un solo temporizador.',
  joinNow: 'Unirme ya', joinAt: time => `Unirme a las ${time}`, countMeIn: 'Me apunto', later: 'Más tarde', until: time => `Hasta las ${time}`, joinSession: 'Unirme a la sesión', joinRound: round => `Unirme desde la ronda ${round}`, joining: 'Uniéndote…',
  startsIn: 'empieza en',
  joined: count => count === 1 ? '1 persona apuntada' : `${count} personas apuntadas`,
  focusing: count => count === 1 ? '1 persona concentrada' : `${count} personas concentradas`,
  youAreIn: time => `Tienes sitio: ${time}`, callAt: time => `Deja Pomo abierto. A las ${time} te pediremos que pulses «Estoy aquí».`,
  doorOpen: '¿Listo? Tu grupo está a punto de empezar', doorHint: 'Pulsa «Estoy aquí» para ocupar tu sitio',
  started: 'Tu grupo ha empezado', lastCall: 'Aún puedes entrar durante',
  callBack: 'Tu grupo te espera', callBackHint: 'Di que estás aquí o seguirán sin ti.', open: 'Abrir la sesión', openRoom: 'Ir a la sala', exitRoom: 'Salir de la sala', placeKept: time => `Tu sitio queda guardado. Te avisaremos a las ${time}.`, inviteHint: 'De momento, solo tú. Envía el enlace a alguien con quien quieras concentrarte.', cancelPlace: 'Cancelar mi sitio', backToList: 'Volver a las sesiones',
  here: 'Estoy aquí', all: 'Todas las sesiones',
  timerStops: 'Tu temporizador actual se detendrá y se guardará su tiempo.',
  checkInBy: time => `Pulsa antes de las ${time} o el grupo seguirá sin ti.`,
  round: (round, rounds) => `Ronda ${round} de ${rounds}`, focus: 'Concentración', rest: 'Descanso', waiting: 'Empieza en', complete: 'Sesión completada',
  goal: 'Objetivo del grupo', autoGoal: 'Si todos se quedan, el grupo llega a', goalOf: (done, goal) => `${done} de ${goal}`,
  goalReached: 'Objetivo cumplido', groupFocused: time => `El grupo se concentró ${time}`, youFocused: time => `Te concentraste ${time}`,
  peopleCount: count => `${count} personas`, met: (count, name) => `${count} sesiones junto a ${name}`, joinNext: time => `Unirme a la próxima, a las ${time}`,
  stats: {
    title: 'Juntos', caption: 'Tu concentración en sesiones en grupo.', time: 'Concentración en grupo', sessions: 'Sesiones', people: 'Personas a tu lado',
    recent: 'Últimas sesiones', key: 'Cada punto es una persona. El rojo eres tú.', alone: 'No hubo nadie más', company: count => count === 1 ? '1 persona contigo' : `${count} personas contigo`,
    more: count => `+${count} más`, companions: 'Más tiempo juntos', times: count => count === 1 ? '1 sesión' : `${count} sesiones`,
    days: (group, other) => `Los días con grupo te concentras ${group} de media; los demás días, ${other}.`,
    empty: 'Tras tu primera sesión en grupo verás con quién te concentraste y cuánto tiempo.', find: 'Ver sesiones en grupo', error: 'No se pudieron cargar tus estadísticas de grupo.', loading: 'Cargando…',
  },
  done: 'Listo', leave: 'Salir de la sesión', leaveAsk: 'No podrás volver a esta sesión. ¿Salir de todos modos?', leaveYes: 'Salir', stay: 'Quedarme',
  noTask: 'Tarea sin definir',
  whoIsComing: 'Quién viene', whoIsHere: 'En la sesión', empty: 'Todavía nadie. Ocupa el primer sitio y otros te seguirán.', host: 'Anfitrión', you: 'Tú', guest: 'Invitado',
  share: 'Copiar enlace', copied: 'Enlace copiado', calendar: 'Añadir al calendario', room: 'Sala', official: 'Organizada por Pomo',
  rulesTitle: 'Cómo funciona',
  rules: [
    ['Llega a tiempo', 'Desde 5 minutos antes del inicio, pulsa «Estoy aquí». Tienes hasta 10 minutos después.'],
    ['Un solo temporizador', 'Las rondas y los descansos empiezan y terminan para todos a la vez.'],
    ['Quédate lo que quieras', 'No hay nada más que confirmar. Si cierras la página o sales, el grupo sigue.'],
  ],
  over: 'Esta sesión ha terminado', tooLate: 'Ya es tarde para unirse a esta', next: 'Ver la próxima sesión', missing: 'Esta sesión no existe o no está abierta para ti.',
  leftHint: 'Saliste de esta sesión. Tu tiempo está guardado.', missedHint: 'Te apuntaste, pero no viniste.',
  plan: 'Crear una sesión', planHint: 'Elige una hora y comparte el enlace.', upcoming: 'Próximamente', yours: 'Tus sesiones', none: 'Aún no hay nada planificado. Crea una sesión e invita a alguien con el enlace.',
  name: 'Nombre', namePlaceholder: 'Nombre, si quieres', when: 'Inicio', day: 'Día', earlier: '5 minutos antes', later5: '5 minutos después', inTime: time => `en ${time}`,
  roundsOf: (rounds, minutes) => `${rounds} rondas de ${minutes} min`,
  create: 'Crear sesión', creating: 'Creando…', cancelSession: 'Cancelar sesión', cancelAsk: '¿Cancelar esta sesión para todos?', keep: 'Mantenerla',
  publicHint: 'Cualquiera en Pomo puede unirse.', roomHint: room => `Quienes pueden abrir ${room} pueden unirse a esta sesión.`,
  invalidTime: 'Elige una hora dentro de los próximos 14 días.',
  loading: 'Cargando sesiones…', loadError: 'No se pudieron cargar las sesiones en grupo.', retry: 'Reintentar', today: 'hoy', tomorrow: 'mañana',
  notifyDoor: 'Tu sesión en grupo empieza en 5 minutos. Abre Pomo y pulsa «Estoy aquí».', notifyFocus: 'Hora de concentrarse. Tu grupo ha empezado.',
  notifyRest: 'Hora del descanso.', notifyComplete: 'Sesión completada. ¡Bien hecho!', notifyCheck: 'Tu grupo te espera. Di que estás aquí.',
  days: 'd', hours: 'h', minutes: 'min', liveNow: 'Concentrados juntos', signup: 'Regístrate para planificar tu propia sesión.',
  standing: { waiting: 'Viene', in: 'Concentrado', finished: 'Terminó', left: 'Salió', missed: 'No vino' },
  ready: 'Listo', fromRound: round => `Desde la ronda ${round}`,
  errors: {
    closed: 'Ya no puedes unirte a esta sesión.', busy: 'Ya estás en otra sesión a esa hora.', full: 'Esta sesión está completa.',
    invalid: 'Revisa los datos e inténtalo de nuevo.', language: 'Elige otras palabras, por favor.', limit: 'Ya organizas 5 sesiones. Termina una primero.',
    signin: 'Inicia sesión para continuar.', missing: 'Esta sesión ya no está disponible.', server: 'Algo salió mal. Inténtalo de nuevo.',
  },
}

export const groupCopy = { en, es }
export type GroupCopy = typeof en
export type Language = keyof typeof groupCopy

const locale = (language: Language) => language === 'es' ? 'es-ES' : 'en-US'

export const clockTime = (at: number, language: Language) =>
  new Intl.DateTimeFormat(locale(language), { hour: 'numeric', minute: '2-digit' }).format(at)

/** Today, tomorrow, or a short weekday with its date. */
export function dayName(at: number, now: number, language: Language) {
  const t = groupCopy[language]
  const days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000)
  const day = days === 0 ? t.today : days === 1 ? t.tomorrow
    : new Intl.DateTimeFormat(locale(language), { weekday: 'short', day: 'numeric' }).format(at)
  return day.charAt(0).toLocaleUpperCase(language) + day.slice(1)
}

export function dayAndTime(at: number, now: number, language: Language) {
  const t = groupCopy[language]
  const days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000)
  const day = days === 0 ? t.today : days === 1 ? t.tomorrow
    : new Intl.DateTimeFormat(locale(language), { weekday: 'long', day: 'numeric', month: 'long' }).format(at)
  return `${day}, ${clockTime(at, language)}`
}

/** 42:10, or 2 h 05 min when the seconds do not matter yet. */
export function countdown(ms: number, language: Language) {
  const t = groupCopy[language]
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  const pad = (value: number) => String(value).padStart(2, '0')
  if (seconds < 3600) return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`
  const minutes = Math.ceil(seconds / 60)
  if (minutes >= 1440) return `${Math.floor(minutes / 1440)} ${t.days} ${Math.floor(minutes % 1440 / 60)} ${t.hours}`
  return `${Math.floor(minutes / 60)} ${t.hours} ${pad(minutes % 60)} ${t.minutes}`
}

export function duration(ms: number, language: Language) {
  const t = groupCopy[language]
  const minutes = Math.floor(ms / 60_000)
  const hours = Math.floor(minutes / 60)
  return [hours ? `${hours} ${t.hours}` : '', minutes % 60 || !hours ? `${minutes % 60} ${t.minutes}` : ''].filter(Boolean).join(' ')
}
