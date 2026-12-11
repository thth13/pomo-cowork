import type { LanguageCode } from './i18n/translations'

export const dailyStoryViews = ['timeline', 'totals', 'rhythm', 'projects', 'focus'] as const
export type DailyStoryView = (typeof dailyStoryViews)[number]

export const dailyStoryCopy = {
  en: {
    title: 'Share my day', empty: 'Finish a focus session today to create your story.',
    style: 'Poster style', content: 'Show on card',
    views: { timeline: 'Session timeline', totals: 'Daily totals', rhythm: 'Focus by time of day', projects: 'Focus by project', focus: 'Focus time only' },
    headline: 'My focus day', startTime: 'Start time', sessionLength: 'Session length', focus: 'Time in focus', sessions: 'Sessions', longest: 'Longest session', average: 'Average session',
    byStart: 'Session start', periods: ['Night · 00–06', 'Morning · 06–12', 'Afternoon · 12–18', 'Evening · 18–24'],
    project: 'Project', noProject: 'No project', other: 'Other',
    moreSessions: (count: number) => `+ ${count} more sessions`,
    share: 'Share story', copyImage: 'Copy image', copied: 'Image copied.', copyError: 'Couldn’t copy the image. You can save the PNG.', save: 'Save PNG', saved: 'Download started.', retry: 'Try again',
    exportError: 'Couldn’t prepare the image.', shareError: 'Sharing was unavailable. You can save the PNG.', downloadError: 'Couldn’t start the download.',
  },
  es: {
    title: 'Compartir mi día', empty: 'Termina una sesión de enfoque hoy para crear tu historia.',
    style: 'Estilo del cartel', content: 'Mostrar en la tarjeta',
    views: { timeline: 'Cronología de sesiones', totals: 'Resumen del día', rhythm: 'Enfoque por hora del día', projects: 'Enfoque por proyecto', focus: 'Solo tiempo de enfoque' },
    headline: 'Mi día de foco', startTime: 'Inicio', sessionLength: 'Duración de la sesión', focus: 'Tiempo de enfoque', sessions: 'Sesiones', longest: 'Sesión más larga', average: 'Duración media',
    byStart: 'Inicio de sesión', periods: ['Madrugada · 00–06', 'Mañana · 06–12', 'Tarde · 12–18', 'Noche · 18–24'],
    project: 'Proyecto', noProject: 'Sin proyecto', other: 'Otros',
    moreSessions: (count: number) => `+ ${count} sesiones más`,
    share: 'Compartir', copyImage: 'Copiar imagen', copied: 'Imagen copiada.', copyError: 'No se pudo copiar la imagen. Puedes guardar el PNG.', save: 'Guardar PNG', saved: 'Descarga iniciada.', retry: 'Reintentar',
    exportError: 'No se pudo preparar la imagen.', shareError: 'No se pudo compartir. Puedes guardar el PNG.', downloadError: 'No se pudo iniciar la descarga.',
  },
}

export interface DailyStoryInput {
  dateKey: string
  sessions: readonly { startedAt: string; minutes: number; projectName?: string | null }[]
}

interface Metric {
  label: string
  value: string
}

interface Bar extends Metric {
  minutes: number
}

export interface DailyStory {
  dateKey: string
  date: string
  headline: string
  sessionCount: number
  focus: Metric
  highlights: Metric[]
  details: {
    kind: 'timeline' | 'breakdown'
    heading: string
    unit: string
    rows: Bar[]
    maximum: number
    note?: string
  } | {
    kind: 'metrics'
    rows: Metric[]
  } | null
}

function duration(total: number) {
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  return hours ? `${hours} h${minutes ? ` ${minutes} min` : ''}` : `${minutes} min`
}

function projectRows(sessions: DailyStoryInput['sessions'], language: LanguageCode) {
  const copy = dailyStoryCopy[language]
  const totals = new Map<string | null, number>()
  for (const session of sessions) {
    const name = session.projectName?.trim() || null
    totals.set(name, (totals.get(name) ?? 0) + session.minutes)
  }
  const rows = Array.from(totals, ([name, minutes]) => ({ label: name ?? copy.noProject, minutes }))
    .sort((a, b) => b.minutes - a.minutes || a.label.localeCompare(b.label, language))
  if (rows.length <= 6) return rows
  const otherMinutes = rows.slice(5).reduce((sum, row) => sum + row.minutes, 0)
  return [...rows.slice(0, 5), { label: copy.other, minutes: otherMinutes }]
}

function periodRows(sessions: DailyStoryInput['sessions'], language: LanguageCode) {
  const rows = dailyStoryCopy[language].periods.map(label => ({ label, minutes: 0 }))
  for (const session of sessions) {
    const period = Math.floor(new Date(session.startedAt).getHours() / 6)
    rows[period].minutes += session.minutes
  }
  return rows
}

export function getDailyStory({ dateKey, sessions }: DailyStoryInput, language: LanguageCode, view: DailyStoryView = 'timeline'): DailyStory {
  const copy = dailyStoryCopy[language]
  const total = sessions.reduce((sum, session) => sum + session.minutes, 0)
  const longest = sessions.reduce((max, session) => Math.max(max, session.minutes), 0)
  const highlights = [
    { label: copy.sessions, value: sessions.length.toLocaleString(language) },
    { label: copy.longest, value: `${longest} min` },
  ]
  const story: DailyStory = {
    dateKey,
    date: new Date(`${dateKey}T12:00:00Z`).toLocaleDateString(language, {
      weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
    }),
    headline: copy.headline, sessionCount: sessions.length,
    focus: { label: copy.focus, value: duration(total) },
    highlights: [], details: null,
  }
  if (view === 'focus' || !sessions.length) return story
  if (view === 'totals') {
    story.details = { kind: 'metrics', rows: [...highlights, { label: copy.average, value: `${Math.round(total / sessions.length)} min` }] }
  } else if (view === 'timeline') {
    const clock = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    const rows = [...sessions].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))
      .slice(0, sessions.length > 6 ? 5 : 6)
      .map(({ startedAt, minutes }) => ({ label: clock.format(new Date(startedAt)), value: `${minutes} min`, minutes }))
    story.details = {
      kind: 'timeline', heading: copy.startTime, unit: copy.sessionLength, rows, maximum: longest,
      note: sessions.length > rows.length ? copy.moreSessions(sessions.length - rows.length) : undefined,
    }
    story.highlights = highlights
  } else {
    const rows = view === 'projects' ? projectRows(sessions, language) : periodRows(sessions, language)
    story.details = {
      kind: 'breakdown', heading: view === 'projects' ? copy.project : copy.byStart, unit: copy.focus,
      rows: rows.map(row => ({ ...row, value: duration(row.minutes) })),
      maximum: Math.max(0, ...rows.map(row => row.minutes)),
    }
    story.highlights = highlights
  }
  return story
}

export function describeDailyStory(story: DailyStory) {
  const { details } = story
  const metricText = ({ label, value }: Metric) => `${label}: ${value}`
  return [
    story.headline, story.date, metricText(story.focus), ...story.highlights.map(metricText),
    ...(details && details.kind !== 'metrics' ? [`${details.heading} / ${details.unit}`] : []),
    ...(details?.rows.map(metricText) ?? []),
    details && details.kind !== 'metrics' ? details.note : '',
  ].filter(Boolean).join('. ')
}
