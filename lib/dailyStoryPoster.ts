import type { DailyStory } from './dailyStory'
import { drawStoryArtwork, type DailyStoryStyle } from './dailyStoryStyles'
import type { LanguageCode } from './i18n/translations'

const mono = '"Courier New", monospace'
const serif = 'Georgia, "Times New Roman", serif'
const sans = 'Arial, sans-serif'

function displayFont(face: DailyStoryStyle['face'], size: number, title = false): string {
  switch (face) {
    case 'italic': return `${title ? 'italic ' : ''}${size}px ${serif}`
    case 'serif': return `${size}px ${serif}`
    case 'mono': return `bold ${size}px ${mono}`
    case 'heavy': return `900 ${size}px "Arial Black", ${sans}`
    case 'sans': return `${size}px ${sans}`
  }
}

function drawPaper(ctx: CanvasRenderingContext2D, style: DailyStoryStyle, split: number) {
  ctx.fillStyle = style.base
  if (style.id === 'sunset') {
    const sky = ctx.createLinearGradient(0, 0, 0, split)
    sky.addColorStop(0, style.base)
    sky.addColorStop(1, style.paper)
    ctx.fillStyle = sky
  }
  ctx.fillRect(0, 0, 360, 640)
  ctx.fillStyle = style.paper
  ctx.fillRect(0, split, 360, 640 - split)
  ctx.save()
  ctx.fillStyle = style.ink
  ctx.strokeStyle = style.ink
  switch (style.id) {
    case 'print':
      ctx.globalAlpha = .1
      for (let y = 0; y < split; y += 4) {
        for (let x = (y % 8) / 2; x < 360; x += 4) ctx.fillRect(x, y, .8, .8)
      }
      break
    case 'orbit':
      ctx.globalAlpha = .14
      for (let i = 0; i < 3; i++) {
        ctx.beginPath()
        ctx.ellipse(330, 60, 180 + i * 24, 80 + i * 9, -.46, 0, Math.PI * 2)
        ctx.stroke()
      }
      break
    case 'herbarium':
      ctx.globalAlpha = .1
      for (let y = 62; y < split; y += 17) ctx.fillRect(12, y, 336, .6)
      ctx.fillRect(16, 0, 1, 640)
      break
    case 'receipt':
      for (let x = 3; x < 360; x += 8) ctx.fillRect(x, split, 4, 1)
      ctx.fillStyle = style.accent
      for (let x = 0; x < 360; x += 12) {
        ctx.beginPath()
        ctx.moveTo(x, 640)
        ctx.lineTo(x + 6, 634)
        ctx.lineTo(x + 12, 640)
        ctx.fill()
      }
      break
    case 'blueprint':
      ctx.globalAlpha = .15
      for (let x = 0; x < 360; x += 16) ctx.fillRect(x, 0, x % 64 ? .5 : 1, 640)
      for (let y = 0; y < 640; y += 16) ctx.fillRect(0, y, 360, y % 64 ? .5 : 1)
      break
    case 'sunset':
      ctx.fillStyle = style.accent
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = .14 + i * .08
        ctx.fillRect(0, split - 9 + i * 5, 360, 1 + i)
      }
      break
    case 'arcade':
      ctx.globalAlpha = .075
      for (let y = 0; y < 640; y += 4) ctx.fillRect(0, y, 360, 1)
      ctx.globalAlpha = .65
      ctx.fillStyle = style.spot
      for (let x = 0; x < 360; x += 12) {
        ctx.fillRect(x, split - 3, 6, 3)
        ctx.fillRect(x + 6, split, 6, 3)
      }
      break
    case 'bauhaus':
      ctx.fillRect(0, split - 2, 360, 4)
      ctx.fillStyle = style.spot
      ctx.fillRect(0, 0, 9, split)
      ctx.fillStyle = style.accent
      ctx.fillRect(0, split + 2, 9, 638 - split)
      break
    case 'ink':
      ctx.globalAlpha = .25
      ctx.fillRect(15, 24, .8, 592)
      break
    case 'cassette':
      ctx.fillStyle = style.spot
      ctx.fillRect(0, split - 8, 360, 5)
      ctx.fillStyle = style.accent
      ctx.fillRect(0, split - 3, 360, 3)
      break
  }
  ctx.restore()
}

function ellipsize(ctx: CanvasRenderingContext2D, text: string, width: number) {
  if (ctx.measureText(text).width <= width) return text
  let visible = ''
  for (const char of Array.from(text)) {
    if (ctx.measureText(`${visible}${char}…`).width > width) break
    visible += char
  }
  return `${visible}…`
}

// Both the onscreen preview and the exported PNG use this 360 × 640 poster.
export function drawDailyStory(canvas: HTMLCanvasElement, story: DailyStory, style: DailyStoryStyle, language: LanguageCode) {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.setTransform(canvas.width / 360, 0, 0, canvas.height / 640, 0, 0)
  const { details } = story
  const summaryFirst = details !== null && style.summaryFirst
  const split = summaryFirst ? 334 : 358
  drawPaper(ctx, style, split)

  const label = (text: string, x: number, y: number, font: string, align: CanvasTextAlign = 'left', width = 312) => {
    ctx.fillStyle = style.ink
    ctx.textAlign = align
    ctx.font = font
    ctx.fillText(text, x, y, width)
  }
  const rule = (x: number, y: number, width: number, height = 1, opacity = .32) => {
    ctx.fillStyle = style.ink
    ctx.globalAlpha = opacity
    ctx.fillRect(x, y, width, height)
    ctx.globalAlpha = 1
  }
  const small = `bold 11px ${mono}`
  const rowFont = `bold 13px ${mono}`
  label('POMO COWORK', 24, 36, `bold 12px ${mono}`)
  label(story.date.toLocaleUpperCase(language), 336, 36, small, 'right', 195)
  rule(24, 47, 312, 1, 1)
  if (style.id === 'print' || !details) {
    label(story.headline, 180, 113, displayFont(style.face, 54, true), 'center')
  } else {
    label(story.headline, 24, 100, displayFont(style.face, 41, true), 'left', 213)
    drawStoryArtwork(ctx, style, 246, 52, 90)
  }

  const detailY = summaryFirst ? 364 : 146
  if (!details) {
    drawStoryArtwork(ctx, style, 68, 163, 224)
  } else if (details.kind === 'metrics') {
    details.rows.forEach((row, index) => {
      const y = detailY + 28 + index * 62
      label(row.label, 24, y, `15px ${sans}`, 'left', 155)
      label(row.value, 336, y + 2, displayFont(style.face, 32), 'right', 146)
      rule(24, y + 16, 312)
    })
  } else {
    label(details.heading.toLocaleUpperCase(language), 24, detailY, small, 'left', 148)
    label(details.unit.toLocaleUpperCase(language), 336, detailY, small, 'right', 156)
    rule(24, detailY + 8, 312)
    details.rows.forEach((row, index) => {
      const y = detailY + 33 + index * 31
      const timeline = details.kind === 'timeline'
      const barX = timeline ? 83 : 24
      const barY = timeline ? y - 9 : y + 5
      const barWidth = timeline ? 194 : 312
      const barHeight = timeline ? 10 : 4
      ctx.font = rowFont
      label(ellipsize(ctx, row.label, timeline ? 55 : 214), 24, y, rowFont)
      label(row.value, 336, y, rowFont, 'right', timeline ? 55 : 90)
      rule(barX, barY, barWidth, barHeight, .12)
      ctx.fillStyle = row.minutes === details.maximum ? style.ink : style.accent
      ctx.fillRect(barX, barY, barWidth * row.minutes / Math.max(1, details.maximum), barHeight)
    })
    if (details.note) label(details.note, 24, detailY + 188, `bold 12px ${mono}`)
  }

  const heroY = summaryFirst ? 124 : split
  const paired = story.highlights.length > 0
  label(story.focus.label.toLocaleUpperCase(language), 180, heroY + (paired ? 39 : 68), `bold 13px ${mono}`, 'center')
  label(story.focus.value, 180, heroY + (paired ? 98 : 147), displayFont(style.face, paired ? 54 : 68), 'center', 308)
  if (paired) {
    rule(26, heroY + 121, 308)
    rule(180, heroY + 138, 1, 52)
    story.highlights.forEach((metric, index) => {
      const x = 102 + index * 156
      label(metric.value, x, heroY + 166, displayFont(style.face, 33), 'center', 140)
      label(metric.label, x, heroY + 190, `13px ${sans}`, 'center', 140)
    })
  }
  rule(26, 580, 308, 1, 1)
  if (style.id === 'print' && details) drawStoryArtwork(ctx, style, 24, 585, 50)
  label('pomo-co.work', 180, 608, `bold 12px ${mono}`, 'center')
}
