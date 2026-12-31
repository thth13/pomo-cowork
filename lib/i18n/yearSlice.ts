import { focusDuration } from '@/lib/wrapped/analytics'
import type { Variety } from '@/lib/wrapped/slice'

const clock = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`
const axis = (minutes: number) => minutes && minutes < 60 ? `${minutes}m` : `${minutes / 60}h`
const en = {
  title: '2026, sliced', recap: '2026 recap', teaser: 'Your year cut open, one seed per session', open: 'Slice it open', ready: 'Your 2026 is ready', later: 'Not now', invitation: 'See your total hours, best month, longest session and biggest project. Every session you ran is a seed inside.', loading: 'Loading your year…',
  empty: 'No focus time recorded in 2026.', error: 'Your year didn’t load. Check your connection and try again.', retry: 'Try again', close: 'Close',
  back: 'Back', next: 'Next', story: 'Chapters', clock, axis, duration: focusDuration,
  scenes: { wind: 'Wind back', slice: 'Total time', year: 'The whole year', hours: 'Hours', vine: 'Days', longest: 'Longest session', minute: 'Timers', project: 'Projects', company: 'Company', packet: 'Your variety' },
  plural: { session: (n: number) => `${n} ${n === 1 ? 'session' : 'sessions'}`, day: (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`, hour: (n: number) => `${n} ${n === 1 ? 'hour' : 'hours'}`, minute: (n: number) => `${n} min` },
  hour: (h: number) => h === 0 ? 'Midnight' : h === 12 ? 'Noon' : `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`,
  wind: { title: 'Your year, sliced open', body: 'Each focus session you ran this year left a seed. Drag the timer back to January, then let go.', action: 'Wind it for me' },
  slice: { title: 'of focus in 2026', seeds: (n: string, many: boolean) => many ? `${n}, one seed each. Wider chambers hold more hours.` : 'One session, one seed. Wider chambers hold more hours.', average: (time: string, days: string) => `That’s ${time} a day on average, over ${days} of work.` },
  year: { title: 'was your best month', body: (time: string, sessions: string, percent: number) => `${time} in ${sessions}, ${percent}% of your year.`, week: (date: string, time: string) => `Each bar is one week. The busiest one began on ${date}, with ${time}.` },
  longest: { title: 'was your longest session', when: (date: string, time: string) => `You started it on ${date} at ${time}.`, tied: (n: number, date: string) => `You reached it ${n} times, first on ${date}.`, typical: (time: string) => `Your sessions are lined up from short to long. A typical one took ${time}.`, usual: (time: string) => `typical: ${time}` },
  project: { title: 'was your biggest project', body: (time: string, percent: number) => `${time}, or ${percent}% of your focus in 2026.`, span: (a: string, b: string) => `You worked on it from ${a} to ${b}.`, day: (date: string) => `You worked on it on ${date}.`, none: (time: string) => `Another ${time} had no project.`, others: 'Other projects' },
  hours: { title: 'is your hour', single: (time: string) => `Your one session began at ${time}.`, count: (n: number, sessions: string, h: number) => `${n} of your ${sessions} began between ${h}:00 and ${(h + 1) % 24}:00.`, range: (a: string, b: string) => `Your earliest start was ${a}. Your latest was ${b}.`, day: 'day', night: 'night' },
  vine: { run: 'in a row', streak: (a: string, b: string) => `From ${a} to ${b} you didn’t skip a day, so that stretch of the vine bore fruit.`, total: (days: string) => `Across the year you focused on ${days}.`, single: 'on the vine', hint: 'Two days in a row grow the first fruit.' },
  minute: {
    weak: (n: number) => `Minute ${n}`, weakTitle: 'is the tricky one', ratio: (a: number, b: number) => `${a} of ${b}`, ratioTitle: (n: number): string => n === 1 ? 'timer finished' : 'timers finished',
    pattern: (percent: number, stopped: number, near: number) => `You finished ${percent}% of your timers. Of the ${stopped} you stopped early, ${near} ended around here.`,
    beyond: (minute: number, percent: number) => `Once you got past minute ${minute}, you finished ${percent}% of the time.`,
    few: (n: number) => `You stopped ${n} ${n === 1 ? 'timer' : 'timers'} early, at no particular minute.`, all: 'You let every timer run to the end.',
    start: 'start', done: (n: number) => `${n} finished`,
  },
  company: { title: 'of your focus had company', none: 'You grew this one on your own', noneBody: 'Nobody else’s timer ran for at least half of any of your sessions.', body: 'Your seeds, grouped by who was working for at least half of the session.', friend: (name: string, time: string) => `${name} was there most, for ${time} of your focus time.`, others: 'Others online', alone: 'Just you' },
  packet: {
    title: 'You grew a', body: (sessions: string, many: boolean): string => many ? `${sessions} in the packet, ready for next year.` : 'One seed in the packet, ready for next year.', turn: 'Turn it over', front: 'See the front', again: 'Start again',
    brand: 'Pomo Cowork seeds, 2026', notes: 'Grower’s notes', sow: 'Sow again in January.',
    harvest: 'Total focus', germination: 'Timers finished', best: 'Best hour', peak: 'Best month', longest: 'Longest session', project: 'Top project', run: 'Longest run', company: 'Grown in company',
  },
  varieties: {
    tim: 'A small plant that fruits early, and it’s already growing.', krim: 'Ripens after dark. Many of your sessions began between 8 pm and 4 am.',
    sun: 'Small and sweet. Most of your sessions were under 20 minutes.', brandy: 'Big and slow. Most of your sessions ran 45 minutes or longer.',
    marzano: 'Dependable all season. You kept coming back all year.', zebra: 'No two stripes alike. You mixed short, medium and long sessions.',
  } as Record<Variety, string>,
  tip: { stopped: (n: number, plan: number) => `stopped at ${n} of ${plan} min`, finished: (n: number) => `${n} min, finished`, stopwatch: (n: number) => `${n} min on the stopwatch` },
}
const es: typeof en = {
  title: '2026, en rodajas', recap: 'Recap 2026', teaser: 'Tu año por dentro, una semilla por sesión', open: 'Abrirlo', ready: 'Tu 2026 está listo', later: 'Ahora no', invitation: 'Descubre tus horas totales, tu mejor mes, tu sesión más larga y tu mayor proyecto. Cada sesión es una semilla.', loading: 'Cargando tu año…',
  empty: 'No registraste tiempo de concentración en 2026.', error: 'No se pudo cargar tu año. Revisa tu conexión e inténtalo de nuevo.', retry: 'Reintentar', close: 'Cerrar',
  back: 'Atrás', next: 'Siguiente', story: 'Capítulos', clock, axis, duration: focusDuration,
  scenes: { wind: 'Volver a enero', slice: 'Tiempo total', year: 'El año entero', hours: 'Horas', vine: 'Días', longest: 'Sesión más larga', minute: 'Temporizadores', project: 'Proyectos', company: 'Compañía', packet: 'Tu variedad' },
  plural: { session: n => `${n} ${n === 1 ? 'sesión' : 'sesiones'}`, day: n => `${n} ${n === 1 ? 'día' : 'días'}`, hour: n => `${n} ${n === 1 ? 'hora' : 'horas'}`, minute: n => `${n} min` },
  hour: h => `${h}:00`,
  wind: { title: 'Tu año, por dentro', body: 'Cada sesión de este año dejó una semilla. Arrastra el temporizador hasta enero y suéltalo.', action: 'Girarlo por mí' },
  slice: { title: 'de concentración en 2026', seeds: (n, many) => many ? `${n}, una semilla cada una. Las cámaras más anchas guardan más horas.` : 'Una sesión, una semilla. Las cámaras más anchas guardan más horas.', average: (time, days) => `Es una media de ${time} al día, en ${days} de trabajo.` },
  year: { title: 'fue tu mejor mes', body: (time, sessions, percent) => `${time} en ${sessions}, el ${percent}% de tu año.`, week: (date, time) => `Cada barra es una semana. La más intensa empezó el ${date}, con ${time}.` },
  longest: { title: 'duró tu sesión más larga', when: (date, time) => `La empezaste el ${date} a las ${time}.`, tied: (n, date) => `Llegaste a ese tiempo ${n} veces, la primera el ${date}.`, typical: time => `Tus sesiones van de la más corta a la más larga. Una típica duró ${time}.`, usual: time => `típica: ${time}` },
  project: { title: 'fue tu mayor proyecto', body: (time, percent) => `${time}, el ${percent}% de tu concentración en 2026.`, span: (a, b) => `Trabajaste en él del ${a} al ${b}.`, day: date => `Trabajaste en él el ${date}.`, none: time => `Otros ${time} no tenían proyecto.`, others: 'Otros proyectos' },
  hours: { title: 'es tu hora', single: time => `Tu única sesión empezó a las ${time}.`, count: (n, sessions, h) => `${n} de tus ${sessions} empezaron entre las ${h}:00 y las ${(h + 1) % 24}:00.`, range: (a, b) => `Tu inicio más temprano fue a las ${a}. El más tardío, a las ${b}.`, day: 'día', night: 'noche' },
  vine: { run: 'seguidos', streak: (a, b) => `Del ${a} al ${b} no fallaste ni un día, y ese tramo de la planta dio frutos.`, total: days => `En todo el año te concentraste ${days}.`, single: 'en la planta', hint: 'Con dos días seguidos crece el primer fruto.' },
  minute: {
    weak: n => `El minuto ${n}`, weakTitle: 'es el más difícil', ratio: (a, b) => `${a} de ${b}`, ratioTitle: n => n === 1 ? 'temporizador completado' : 'temporizadores completados',
    pattern: (percent, stopped, near) => `Completaste el ${percent}% de tus temporizadores. De los ${stopped} que detuviste antes, ${near} acabaron por aquí.`,
    beyond: (minute, percent) => `Cuando pasaste del minuto ${minute}, terminaste el ${percent}% de las veces.`,
    few: n => `Detuviste ${n} ${n === 1 ? 'temporizador' : 'temporizadores'} antes de tiempo, sin un minuto en particular.`, all: 'Dejaste que todos los temporizadores llegaran al final.',
    start: 'inicio', done: n => `${n} ${n === 1 ? 'completado' : 'completados'}`,
  },
  company: { title: 'de tu tiempo tuvo compañía', none: 'Esta cosecha fue solo tuya', noneBody: 'Ningún otro temporizador coincidió con al menos la mitad de una de tus sesiones.', body: 'Tus semillas, según quién trabajó durante al menos la mitad de la sesión.', friend: (name, time) => `Quien más te acompañó fue ${name}: ${time} de tu tiempo.`, others: 'Otras personas', alone: 'Solo tú' },
  packet: {
    title: 'Cultivaste', body: (sessions, many) => many ? `${sessions} en el sobre, listas para el próximo año.` : 'Una semilla en el sobre, lista para el próximo año.', turn: 'Darle la vuelta', front: 'Ver el frente', again: 'Empezar de nuevo',
    brand: 'Semillas Pomo Cowork, 2026', notes: 'Notas de cultivo', sow: 'Vuelve a sembrar en enero.',
    harvest: 'Tiempo total', germination: 'Completados', best: 'Mejor hora', peak: 'Mejor mes', longest: 'Sesión más larga', project: 'Proyecto principal', run: 'Racha más larga', company: 'En compañía',
  },
  varieties: {
    tim: 'Una planta pequeña que da fruto pronto, y ya está creciendo.', krim: 'Madura de noche. Muchas de tus sesiones empezaron entre las 20:00 y las 4:00.',
    sun: 'Pequeño y dulce. La mayoría de tus sesiones duró menos de 20 minutos.', brandy: 'Grande y sin prisa. La mayoría de tus sesiones duró 45 minutos o más.',
    marzano: 'Fiable toda la temporada. Volviste una y otra vez durante el año.', zebra: 'No hay dos rayas iguales. Mezclaste sesiones cortas, medianas y largas.',
  },
  tip: { stopped: (n, plan) => `detenida en ${n} de ${plan} min`, finished: n => `${n} min, completada`, stopwatch: n => `${n} min con cronómetro` },
}
export const sliceCopy = { en, es }
