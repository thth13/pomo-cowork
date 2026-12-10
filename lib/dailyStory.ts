import type { LanguageCode } from './i18n/translations'

export const dailyStoryCopy = {
  en: {
    title: 'Share my day', empty: 'Finish a focus session today to create your story.',
    headline: 'My focus day', startTime: 'Start time', sessionLength: 'Session length', focus: 'Time in focus', sessions: 'Sessions', longest: 'Longest session',
    moreSessions: (count: number) => `+ ${count} more sessions`,
    share: 'Share story', copyImage: 'Copy image', copied: 'Image copied.', copyError: 'Couldn’t copy the image. You can save the PNG.', save: 'Save PNG', saved: 'Download started.', retry: 'Try again',
    exportError: 'Couldn’t prepare the image.', shareError: 'Sharing was unavailable. You can save the PNG.', downloadError: 'Couldn’t start the download.',
  },
  es: {
    title: 'Compartir mi día', empty: 'Termina una sesión de enfoque hoy para crear tu historia.',
    headline: 'Mi día de foco', startTime: 'Inicio', sessionLength: 'Duración de la sesión', focus: 'Tiempo de enfoque', sessions: 'Sesiones', longest: 'Sesión más larga',
    moreSessions: (count: number) => `+ ${count} sesiones más`,
    share: 'Compartir', copyImage: 'Copiar imagen', copied: 'Imagen copiada.', copyError: 'No se pudo copiar la imagen. Puedes guardar el PNG.', save: 'Guardar PNG', saved: 'Descarga iniciada.', retry: 'Reintentar',
    exportError: 'No se pudo preparar la imagen.', shareError: 'No se pudo compartir. Puedes guardar el PNG.', downloadError: 'No se pudo iniciar la descarga.',
  },
}

export interface DailyStoryInput {
  dateKey: string
  sessions: readonly { startedAt: string; minutes: number }[]
}

export function getDailyStory({ dateKey, sessions }: DailyStoryInput, language: LanguageCode) {
  const clock = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const total = sessions.reduce((sum, session) => sum + session.minutes, 0)
  const longestMinutes = sessions.reduce((longest, session) => Math.max(longest, session.minutes), 0)
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  const visibleSessions = [...sessions]
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))
    .slice(0, sessions.length > 6 ? 5 : 6)
    .map(session => ({ start: clock.format(new Date(session.startedAt)), minutes: session.minutes }))

  return {
    date: new Date(`${dateKey}T12:00:00Z`).toLocaleDateString(language, {
      weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
    }),
    dateKey,
    duration: hours ? `${hours} h${minutes ? ` ${minutes} min` : ''}` : `${minutes} min`,
    visibleSessions,
    sessionCount: sessions.length,
    hiddenCount: sessions.length - visibleSessions.length,
    longestMinutes,
  }
}

type Story = ReturnType<typeof getDailyStory>
const ink = '#392329'
const paper = '#fff2ca'
const mono = '"Courier New", monospace'
const serif = 'Georgia, "Times New Roman", serif'

// Draw in 360 × 640 poster coordinates at triple resolution for the PNG.
export function drawDailyStory(canvas: HTMLCanvasElement, story: Story, language: LanguageCode) {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.setTransform(3, 0, 0, 3, 0, 0)
  const copy = dailyStoryCopy[language]
  const label = (value: string, x: number, y: number, font: string, maxWidth = 312) => {
    ctx.fillStyle = ink
    ctx.font = font
    ctx.fillText(value, x, y, maxWidth)
  }

  ctx.fillStyle = '#f7b9a6'
  ctx.fillRect(0, 0, 360, 640)
  // Offset rows of ink dots give the poster a printed-paper texture.
  ctx.fillStyle = '#a650471e'
  for (let y = 0; y < 360; y += 4) {
    for (let x = (y % 8) / 2; x < 360; x += 4) ctx.fillRect(x, y, 0.8, 0.8)
  }
  ctx.fillStyle = ink
  ctx.fillRect(24, 47, 312, 1)
  label('POMO COWORK', 24, 36, `bold 12px ${mono}`)
  ctx.textAlign = 'right'
  label(story.date.toLocaleUpperCase(language), 336, 36, `bold 10px ${mono}`, 195)
  ctx.textAlign = 'center'
  label(copy.headline, 180, 113, `italic 54px ${serif}`, 312)

  ctx.textAlign = 'left'
  label(copy.startTime.toLocaleUpperCase(language), 24, 146, `bold 11px ${mono}`)
  ctx.textAlign = 'right'
  label(copy.sessionLength.toLocaleUpperCase(language), 336, 146, `bold 11px ${mono}`)
  ctx.fillStyle = '#39232948'
  ctx.fillRect(24, 154, 312, 1)

  const trackX = 83
  const trackWidth = 194
  story.visibleSessions.forEach(({ start, minutes }, index) => {
    const y = 175 + index * 31
    ctx.textAlign = 'left'
    label(start, 24, y + 4, `bold 13px ${mono}`)
    ctx.fillStyle = '#39232918'
    ctx.fillRect(trackX, y - 5, trackWidth, 10)
    ctx.fillStyle = minutes === story.longestMinutes ? ink : '#995557'
    ctx.fillRect(trackX, y - 5, trackWidth * minutes / story.longestMinutes, 10)
    ctx.textAlign = 'right'
    label(`${minutes} min`, 336, y + 4, `bold 13px ${mono}`, 55)
  })
  if (story.hiddenCount > 0) {
    ctx.textAlign = 'left'
    label(copy.moreSessions(story.hiddenCount), 24, 334, `bold 12px ${mono}`)
  }

  ctx.fillStyle = paper
  ctx.fillRect(0, 358, 360, 282)
  ctx.textAlign = 'center'
  label(copy.focus.toLocaleUpperCase(language), 180, 397, `bold 13px ${mono}`)
  label(story.duration, 180, 456, `54px ${serif}`, 308)
  ctx.fillStyle = '#c9aa88'
  ctx.fillRect(26, 479, 308, 1)
  ctx.fillRect(180, 496, 1, 52)
  label(String(story.sessionCount), 102, 524, `33px ${serif}`, 140)
  label(`${story.longestMinutes} min`, 258, 524, `33px ${serif}`, 140)
  label(copy.sessions, 102, 548, '13px Arial, sans-serif')
  label(copy.longest, 258, 548, '13px Arial, sans-serif')
  ctx.fillStyle = ink
  ctx.fillRect(26, 580, 308, 1)
  label('pomo-co.work', 180, 608, `bold 12px ${mono}`)
  ctx.textAlign = 'left'
}
