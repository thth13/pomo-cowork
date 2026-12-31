import type { LanguageCode } from '@/lib/i18n/translations'
import { describeSky, yearCopy } from '@/lib/i18n/yearWrapped'
import { focusDuration } from './analytics'
import { lakeSkies, paintLake } from './lake'
import { constellation, starShape } from './constellation'
import type { YearReport } from './year'

export async function yearCard(data: YearReport, language: LanguageCode) {
  const copy = yearCopy[language]
  const sky = describeSky(data, language)
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1920
  const lake = document.createElement('canvas')
  lake.width = 144
  lake.height = 256
  const ctx = canvas.getContext('2d'), background = lake.getContext('2d')
  if (!ctx || !background) throw new Error('Canvas unavailable')
  paintLake(background, lakeSkies[7], 2, true)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(lake, 0, 0, canvas.width, canvas.height)
  ctx.textAlign = 'center'
  const label = (value: string, y: number, font: string, color = '#fff7df') => {
    ctx.fillStyle = color
    ctx.font = font
    ctx.fillText(value, 540, y, 948)
  }
  label('POMO COWORK   ✦   ' + copy.title.toUpperCase(), 105, 'bold 32px monospace', '#ffdb95')
  const { points, path } = constellation(data.stars)
  ctx.save()
  ctx.translate(76, 148)
  ctx.scale(2.9, 2.9)
  ctx.beginPath()
  path.forEach(({ x, y }) => ctx.lineTo(x, y))
  ctx.strokeStyle = '#ffe6b4cc'
  ctx.lineWidth = .7
  ctx.stroke()
  for (const p of points) {
    ctx.beginPath()
    ctx.globalAlpha = p.opacity
    ctx.fillStyle = p.anchor ? '#ffdb95' : '#fff7df'
    if (p.anchor) starShape.forEach(([x, y]) => ctx.lineTo(p.x + x * p.radius, p.y + y * p.radius))
    else ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
  label(sky.name, 826, 'italic bold 118px Georgia, serif', '#ffdb95')
  label(sky.caption, 913, '500 36px system-ui')
  label(sky.stars + '   ·   ' + focusDuration(data.minutes), 997, 'bold 40px system-ui')
  label('pomo-co.work', 1825, 'bold 38px monospace')
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(new Error('Export failed')), 'image/png'))
  return new File([blob], 'pomo-cowork-wrapped-2026.png', { type: 'image/png' })
}
