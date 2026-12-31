import type { LanguageCode } from './translations'
import type { YearReport } from '@/lib/wrapped/year'
import { starType } from '@/lib/wrapped/year'
import { focusDuration } from '@/lib/wrapped/analytics'

export const yearCopy = {
  en: {
    title: '2026 Wrapped', invitation: 'Your year in stars', open: 'See my year', ready: 'Your 2026 Wrapped is ready',
    loading: 'Loading your year…', empty: 'No focus time recorded in 2026.',
    cover: ['Written in', 'the stars'], first: 'Your first session of 2026', admit: 'Admit one', start: 'Local start', duration: 'Duration',
    quiz: 'Which day of the week kept drawing you back?', right: 'You called it!', reveal: 'The answer was…',
    show: 'Show answer', visits: (count: number, day: string) => `You focused on ${count} different ${day}s in 2026.`,
    encore: 'One more round', extra: 'after your first session of the day',
    returns: (days: number) => days === 1 ? 'On one day, you came back for more.' : `You came back for another session on ${days} days.`,
    back: 'You came back', gap: (n: number) => `${n} days away`,
    landing: (time: string) => `Your first session back lasted ${time}.`,
    milestone: 'A milestone in orbit', crossing: (hour: number) => hour === 1 ? 'Your first hour' : `${hour} hours`,
    crossed: (n: number, date: string) => `Session #${n} on ${date} got you there.`,
    sky: 'Your constellation', one: 'One day, one star.', stars: (n: number) => `${n} days, ${n} stars.`,
    legend: 'Longer focus days make bigger stars.', linked: 'The line connects your seven brightest days.',
    names: { spark: 'First Light', binary: 'Twin Stars', pulsar: 'The Pulsar', meteor: 'The Meteor', beacon: 'The Beacon', prism: 'The Prism' },
    replay: 'Replay', share: 'Share my sky', play: 'Play story', pause: 'Pause story', privacy: 'The card leaves out your name and dates.',
    shareText: (name: string, time: string) => `My 2026 constellation is ${name}. I spent ${time} in focus with Pomo Cowork.`,
  },
  es: {
    title: 'Resumen de 2026', invitation: 'Tu año en estrellas', open: 'Ver mi año', ready: 'Tu resumen de 2026 está listo',
    loading: 'Cargando tu año…', empty: 'No registraste tiempo de concentración en 2026.',
    cover: ['Escrito en', 'las estrellas'], first: 'Tu primera sesión de 2026', admit: 'Entrada', start: 'Hora local', duration: 'Duración',
    quiz: '¿Qué día de la semana volviste más a menudo?', right: '¡Acertaste!', reveal: 'La respuesta era…',
    show: 'Ver respuesta', visits: (count: number, day: string) => `En 2026 te concentraste ${count} ${day.endsWith('s') ? day : day + 's'} distintos.`,
    encore: 'Otra ronda', extra: 'después de la primera sesión del día',
    returns: (days: number) => days === 1 ? 'Un día volviste para otra sesión.' : `En ${days} días volviste para otra sesión.`,
    back: 'Volviste', gap: (n: number) => `${n} días de pausa`,
    landing: (time: string) => `Tu primera sesión al volver duró ${time}.`,
    milestone: 'Un hito en órbita', crossing: (hour: number) => hour === 1 ? 'Tu primera hora' : `${hour} horas`,
    crossed: (n: number, date: string) => `Alcanzaste esta marca en la sesión n.º ${n} del ${date}.`,
    sky: 'Tu constelación', one: 'Un día, una estrella.', stars: (n: number) => `${n} días, ${n} estrellas.`,
    legend: 'Más tiempo, estrellas más grandes.', linked: 'La línea une tus siete días más brillantes.',
    names: { spark: 'Primera luz', binary: 'Estrellas gemelas', pulsar: 'El púlsar', meteor: 'El meteoro', beacon: 'El faro', prism: 'El prisma' },
    replay: 'Repetir', share: 'Compartir mi cielo', play: 'Reproducir', pause: 'Pausar', privacy: 'La tarjeta omite tu nombre y las fechas.',
    shareText: (name: string, time: string) => `Mi constelación de 2026 es ${name}. Me concentré durante ${time} con Pomo Cowork.`,
  },
}

export function describeSky(r: YearReport, language: LanguageCode) {
  const copy = yearCopy[language]
  const type = starType(r)
  const name = copy.names[type]
  const [short, medium, long] = r.lengths
  const days = r.stars.length
  const captions = language === 'es' ? {
    spark: days === 1 ? 'Tu primera estrella ya está en el cielo.' : 'Dos días de concentración dibujaron tu primera línea.',
    binary: `En ${r.repeatDays} de tus ${days} días activos hiciste más de una sesión.`,
    pulsar: `${long} de tus ${r.sessions} sesiones duraron 45 minutos o más.`,
    meteor: `${short} de tus ${r.sessions} sesiones duraron menos de 20 minutos.`,
    beacon: `${medium} de tus ${r.sessions} sesiones duraron entre 20 y 44 minutos.`,
    prism: `Combinaste ${short} sesiones cortas, ${medium} medianas y ${long} largas.`,
  } : {
    spark: days === 1 ? 'Your first star is in the sky.' : 'Two days of focus drew your first line.',
    binary: `You started a second session on ${r.repeatDays} of your ${days} active days.`,
    pulsar: `${long} of your ${r.sessions} sessions lasted at least 45 minutes.`,
    meteor: `${short} of your ${r.sessions} sessions lasted under 20 minutes.`,
    beacon: `${medium} of your ${r.sessions} sessions lasted 20 to 44 minutes.`,
    prism: `You mixed ${short} short, ${medium} medium and ${long} long sessions.`,
  }
  return { name, caption: captions[type], stars: days === 1 ? copy.one : copy.stars(days), text: copy.shareText(name, focusDuration(r.minutes)) }
}
