import { ALONE, MONTH_DAYS, MONTH_START, OTHERS, PROJECT_LIMIT, monthOf, weekOf, type SceneId, type Seed, type SliceSummary } from './slice'

// Pixel art for the annual story. Every seed is one session and flies from scene to scene.
// Scenery is drawn small and snapped to a fixed palette; seeds and labels stay sharp above it.
export interface SliceTheme {
  fields: Record<SceneId, string>
  ink: string
  shadow: string
  alone: string
  night: string
  seed: string
  ripe: string
}
export interface SliceLabels {
  months: string[]
  day: string
  night: string
  start: string
  minutes: (n: number) => string
  finished: (n: number) => string
  axis: (minutes: number) => string
  duration: (minutes: number) => string
  usual: string
  project: string
  group: (who: number, name: string | undefined, minutes: number) => string
}
export const NIGHT_INK = '#eceee4'
export const TOMATO_INK = '#fff3ed'
export const TOMATO = '#b94e3e'

type Box = { x: number; y: number; w: number; h: number }
type Target = { x: number; y: number; s: number; c: string; a: number; d: number; gone?: boolean }
type Flight = Target & { seed: Seed; from: Target; to: Target; bend: number }
type Pen = CanvasRenderingContext2D
type Label = { text: string; x: number; y: number; color: string; align: CanvasTextAlign; font: string; m: DOMMatrix; alpha: number; old: boolean }

const { sin, cos, min, max, sqrt, PI, floor, round, abs } = Math
const TAU = PI * 2, GOLDEN = 2.39996
const clamp = (v: number, a = 0, b = 1) => max(a, min(b, v))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const ease = (t: number) => 1 - (1 - clamp(t)) ** 3
const inOut = (v: number) => { const t = clamp(v); return t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2 }
const pop = (v: number) => { const t = clamp(v); return 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2 }
// Stable scatter per seed, so a replay looks the same.
const noise = (n: number) => { const v = sin(n * 12.9898 + 4.1) * 43758.5453; return v - floor(v) }

export const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const palette = ['#f1efe7', '#fbfaf5', '#e1e6d6', '#d0d3c6', '#b0b5a6', '#647b5b', '#879867', '#c8d29b', '#303a32', '#252e28', '#3d4a3f', TOMATO, '#983e32', '#d2705d', '#e8a695', '#f3e5de', '#6e2a24', '#f0d999', '#e8c46f', '#4c6346']
export function snapper(colors: string[]) {
  const swatches = Array.from(new Set(colors)).map(rgb), lookup = new Int32Array(32768).fill(-1)
  return (c: Pen, w: number, h: number) => {
    const image = c.getImageData(0, 0, w, h), d = image.data
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) { d[i + 3] = 0; continue }
      const key = (d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3
      if (lookup[key] < 0) {
        let best = Infinity
        swatches.forEach((p, n) => {
          const distance = (p[0] - d[i]) ** 2 * .6 + (p[1] - d[i + 1]) ** 2 + (p[2] - d[i + 2]) ** 2 * .5
          if (distance < best) { best = distance; lookup[key] = n }
        })
      }
      const p = swatches[lookup[key]]
      d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2]; d[i + 3] = 255
    }
    c.putImageData(image, 0, 0)
  }
}

function lobed(c: Pen, x: number, y: number, r: number, sx = 1, sy = 1, k = .01, n = 5, turn = 0) {
  c.beginPath()
  for (let i = 0; i <= 72; i++) {
    const a = i / 72 * TAU, R = r * (1 + k * cos(n * a + turn))
    c.lineTo(x + cos(a) * R * sx, y + sin(a) * R * sy)
  }
  c.closePath()
}
function stem(c: Pen, x: number, y: number, r: number, turn = 0) {
  c.fillStyle = c.strokeStyle = '#647b5b'
  c.beginPath()
  for (let i = 0; i <= 20; i++) {
    const a = i / 20 * TAU + turn, R = i % 4 === 0 ? r : i % 2 ? r * .42 : r * .24
    c.lineTo(x + cos(a) * R, y + sin(a) * R * .43)
  }
  c.fill()
  c.lineWidth = r * .16; c.lineCap = 'round'
  c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + r * .05, y - r * .35, x + r * .24, y - r * .6); c.stroke()
}
export interface TomatoLook { long?: boolean; zebra?: boolean; ribs?: boolean; turn?: number }
const red = ['#e8a695', TOMATO, '#983e32']
export function tomato(c: Pen, x: number, y: number, r: number, colors = red, look: TomatoLook = {}) {
  const sx = look.long ? .68 : 1.04, sy = look.long ? 1.12 : .9, turn = look.turn ?? 0
  const skin = c.createRadialGradient(x - r * .35 * sx, y - r * .4 * sy, r * .05, x, y, r * 1.15)
  skin.addColorStop(0, colors[0]); skin.addColorStop(.3, colors[1]); skin.addColorStop(.72, colors[1]); skin.addColorStop(1, colors[2])
  c.fillStyle = skin; lobed(c, x, y, r, sx, sy); c.fill()
  c.save(); c.clip()
  if (look.ribs) {
    c.strokeStyle = '#6e2a2466'; c.lineWidth = r * .05
    for (let i = 0; i < 9; i++) {
      const f = ((i / 9 * TAU + turn) % TAU + TAU) % TAU
      if (cos(f) < -.1) continue
      const X = sin(f) * r * sx
      c.beginPath(); c.moveTo(x + X * .12, y - r * sy * .8)
      c.bezierCurveTo(x + X * 1.15, y - r * sy * .75, x + X * 1.2, y + r * sy * .6, x + X * .25, y + r * sy); c.stroke()
    }
  }
  if (look.zebra) {
    c.strokeStyle = '#4c6346'; c.lineWidth = r * .09
    for (let i = -4; i < 5; i++) {
      c.beginPath(); c.moveTo(x + i * r * .08, y - r)
      c.quadraticCurveTo(x + i * r * .36 + sin(i * 9) * r * .08, y, x + i * r * .1, y + r); c.stroke()
    }
  }
  c.restore()
  if (r > 30) { c.fillStyle = '#f3e5de'; c.beginPath(); c.ellipse(x - r * .45 * sx, y - r * .42 * sy, r * .2, r * .1, -.6, 0, TAU); c.fill() }
  stem(c, x, y - r * .78 * sy, r * .52, turn)
}

export function createSliceScene({ stage, scenery, front, text, seeds, summary, labels, theme, pixelFont, reduced, onOpen, onHover, onLayout }: {
  stage: HTMLElement; scenery: HTMLCanvasElement; front: HTMLCanvasElement; text: HTMLElement
  seeds: Seed[]; summary: SliceSummary; labels: SliceLabels; theme: SliceTheme; pixelFont: string; reduced: boolean
  onOpen: () => void
  onHover: (hit: { seed: Seed; x: number; y: number } | null) => void
  onLayout: (packet: Box) => void
}) {
  const art = scenery.getContext('2d', { willReadFrequently: true })
  const ink = front.getContext('2d')
  if (!art || !ink) return null
  const g = art, q = ink
  const snap = snapper([...palette, ...Object.values(theme.fields), theme.shadow, theme.alone, theme.night])
  const bodyFont = getComputedStyle(stage).fontFamily
  const n = seeds.length
  // Dense years need smaller seeds inside the slice.
  const crowd = min(1, sqrt(420 / n))
  let W = 0, H = 0, px = 3, dpr = 1
  let box: Box = { x: 0, y: 0, w: 1, h: 1 }, oldBox = box
  let current: SceneId = 'wind', previous: SceneId | null = null, since = performance.now()
  let wind = 0, drag: { x: number; wind: number } | null = null
  let auto: { at: number; from: number; up: boolean } | null = null
  let flights: Flight[] = [], hot: Flight | null = null, written: Label[] = [], writingOld = false
  let blocks: (Box & { color: string; old: boolean })[] = []
  let request = 0, disposed = false

  const label = (c: Pen, value: string, x: number, y: number, color: string, size = 12, align: CanvasTextAlign = 'center', pixel = false) => {
    written.push({ text: value, x, y, color, align, m: c.getTransform(), alpha: c.globalAlpha, old: writingOld,
      font: pixel ? `400 ${size}px ${pixelFont}` : `600 ${size}px ${bodyFont}` })
  }

  // Scenery blocks sit on whole art pixels. Narrow chart bars stay sharp on the front canvas.
  const block = (x: number, y: number, w: number, h: number) => {
    const X = round(x / px) * px, Y = round(y / px) * px
    g.fillRect(X, Y, max(px, round((x + w) / px) * px - X), max(px, round((y + h) / px) * px - Y))
  }

  // Shared geometry for the drawings and the seeds that sit on them.
  const dial = (b: Box) => ({ r: min(b.w * .42, b.h * .44), x: b.x + b.w / 2, y: b.y + b.h * .54 })
  const cut = (b: Box) => {
    const weights = summary.months.map(m => max(m / summary.total, .022)), whole = weights.reduce((a, w) => a + w, 0)
    let a = -PI / 2
    return { r: min(b.w, b.h) * .485, x: b.x + b.w / 2, y: b.y + b.h / 2, wedges: weights.map(w => { const start = a; a += w / whole * TAU; return [start, a] }) }
  }
  const clock = (b: Box) => ({ r: min(b.w, b.h) * .47, x: b.x + b.w / 2, y: b.y + b.h / 2 })
  const hourAngle = (h: number) => h / 24 * TAU + PI / 2 // Noon points up.
  const onVine = (b: Box, day: number) => {
    const m = monthOf(day), row = b.h / 12, left = b.x + 38 + row * .45, width = b.w - 38 - row * .95
    const f = (day - MONTH_START[m]) / (MONTH_DAYS[m] - 1)
    return { x: left + (m % 2 ? 1 - f : f) * width, y: b.y + (m + .62) * row + sin(day * .55) * row * .08, m }
  }
  const vinePath = (b: Box) => {
    const row = b.h / 12, points: number[][] = []
    for (let d = 0; d < 365; d++) {
      const p = onVine(b, d); points.push([p.x, p.y, d])
      if (d === 364) break
      const next = onVine(b, d + 1), side = p.m % 2 ? -1 : 1
      if (next.m !== p.m) for (let i = 1; i < 8; i++) {
        const a = i / 8 * PI
        points.push([mix(p.x, next.x, i / 8) + side * sin(a) * row * .42, mix(p.y, next.y, (1 - cos(a)) / 2), d + i / 8])
      }
    }
    return points
  }
  const [streakFrom, streakTo] = summary.streak, hasStreak = streakTo > streakFrom
  const inStreak = (day: number) => hasStreak && day >= streakFrom && day <= streakTo
  const perDay = Array<number>(365).fill(0)
  seeds.forEach(seed => { perDay[seed.day]++ })
  const stops: Record<number, number> = {}
  seeds.forEach(seed => { if (seed.stopped) stops[seed.minutes] = (stops[seed.minutes] ?? 0) + 1 })
  const tallest = max(1, ...Object.values(stops))
  const lastMinute = max(60, Math.ceil(max(0, ...Object.keys(stops).map(Number)) / 30) * 30)
  const minutes = (b: Box) => {
    const r = min(b.w * .3, b.h * .25), bar = (b.w - 16) / lastMinute
    return { r, x: b.x + b.w / 2, y: b.y + r + 2, base: b.y + b.h - 34, bar, gap: min(max(bar * 1.5, 5), (b.h - 2 * r - 110) / tallest, 20) }
  }
  const clusters = (b: Box) => {
    const k = sqrt(.34 * b.w * b.h / PI / n), cx = b.x + b.w / 2, cy = b.y + b.h / 2
    const list = summary.groups.map((group, i) => {
      const a = i / summary.groups.length * TAU + .5
      return { ...group, r: min(max(k * sqrt(group.count), 30), min(b.w, b.h) * .3), x: cx + cos(a) * b.w * .3, y: cy + sin(a) * b.h * .3 }
    })
    for (let step = 0; step < 400; step++) {
      list.forEach(a => { a.x += (cx - a.x) * .012; a.y += (cy - a.y) * .012 })
      list.forEach((a, i) => list.slice(i + 1).forEach(other => {
        const dx = other.x - a.x || .1, dy = other.y - a.y || .1, d = sqrt(dx * dx + dy * dy), push = a.r + other.r + 50 - d
        if (push <= 0) return
        a.x -= dx / d * push / 2; a.y -= dy / d * push / 2; other.x += dx / d * push / 2; other.y += dy / d * push / 2
      }))
      list.forEach(a => { a.x = clamp(a.x, b.x + max(a.r, 54), b.x + b.w - max(a.r, 54)); a.y = clamp(a.y, b.y + a.r + 8, b.y + b.h - a.r - 28) })
    }
    return list
  }
  // Charts of time share one scale: at most five round steps up to the tallest value.
  const scale = (highest: number) => {
    const step = [5, 10, 15, 30, 60, 120, 300, 600, 1200, 3000].find(size => highest / size <= 5) ?? 6000
    return { step, top: Math.ceil(highest / step) * step }
  }
  const plot = (b: Box) => ({ x: b.x + 34, y: b.y + 34, w: b.w - 38, h: min(b.h - 62, 430), base: b.y + 34 + min(b.h - 62, 430) })
  const weekScale = scale(max(...summary.weeks)), lengthScale = scale(summary.longest.minutes)
  const topFrom = MONTH_START[summary.topMonth], topTo = topFrom + MONTH_DAYS[summary.topMonth]
  const weekBar = (b: Box, w: number) => { const p = plot(b), slot = p.w / 365 * 7; return { x: p.x + w * slot + slot * .12, w: slot * .76 } }
  const weekIsTop = (w: number) => w * 7 + 3 >= topFrom && w * 7 + 3 < topTo
  const ranks = seeds.map((_, i) => i).sort((a, b) => seeds[a].minutes - seeds[b].minutes || (seeds[a] === summary.longest ? 1 : seeds[b] === summary.longest ? -1 : a - b))
  const line = (b: Box) => { const p = plot(b); return { ...p, w: p.w - 26, y: p.y + 14, h: p.h - 14 } }
  const beds = (b: Box) => {
    const row = min(b.h / summary.projects.length, 86), y = b.y + (b.h - row * summary.projects.length) / 2, bar = clamp(row - 38, 8, 30)
    return { bar, rows: summary.projects.map((project, i) => ({ ...project, y: y + i * row, w: max(6, project.minutes / max(...summary.projects.map(p => p.minutes)) * b.w) })) }
  }
  let company = clusters(box)
  const packet = (b: Box): Box => {
    const h = min(b.h * .94, 430, b.w * .8 * 1.4), w = h / 1.4
    return { w, h, x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2 }
  }

  const place: Record<SceneId, (b: Box) => Target[]> = {
    wind: b => { const p = dial(b); return seeds.map((_, i) => ({ x: p.x + (noise(i) - .5) * p.r * .9, y: p.y + (noise(i + .5) - .5) * p.r * .7, s: 2, a: 0, d: 0, c: '#f0d999' })) },
    slice: b => {
      const p = cut(b), used = Array<number>(12).fill(0), total = Array<number>(12).fill(0)
      seeds.forEach(seed => { total[monthOf(seed.day)]++ })
      return seeds.map(seed => {
        const m = monthOf(seed.day), [from, to] = p.wedges[m], i = used[m]++, depth = (i + .5) / total[m]
        const r = p.r * sqrt(mix(.4 ** 2, .73 ** 2, depth)), pad = min((to - from) * .32, .075 * p.r / r + .03)
        const a = mix(from + pad, to - pad, (i * .618034 + .31) % 1)
        return { x: p.x + cos(a) * r, y: p.y + sin(a) * r, s: p.r * (.0085 + .0125 * sqrt(min(seed.minutes, 90) / 60)) * crowd, c: '#f0d999', a: 1, d: .25 + m * .07 + depth * .25 }
      })
    },
    year: b => {
      const p = plot(b), used = Array<number>(52).fill(0)
      return seeds.map((seed, i) => {
        const w = weekOf(seed.day), bar = weekBar(b, w), height = seed.minutes / weekScale.top * p.h, y = p.base - used[w] - height / 2
        used[w] += height
        const s = clamp(height * .42, .9, bar.w * .36)
        return { x: bar.x + bar.w / 2 + (noise(i) - .5) * max(0, bar.w - s * 2.6), y, s, c: weekIsTop(w) ? '#fff3ed' : '#f0d999', a: 1, d: .2 + seed.day / 365 * 1.4 }
      })
    },
    longest: b => {
      const p = line(b), s = clamp(p.w / n * .42, 2, 6), targets: Target[] = []
      ranks.forEach((i, rank) => {
        const best = seeds[i] === summary.longest
        targets[i] = { x: p.x + (n > 1 ? rank / (n - 1) : 1) * p.w, y: p.base - seeds[i].minutes / lengthScale.top * p.h, s: best ? 5 : s, c: best ? '#f0d999' : theme.seed, a: 1, d: .1 + rank / n * 1.2 }
      })
      return targets
    },
    project: b => {
      const { rows, bar } = beds(b), used: Record<number, number> = {}
      const length = rows.reduce((sum, row) => sum + row.w, 0), planted = seeds.filter(seed => seed.project >= 0).length
      const s = clamp(sqrt(length * bar / max(1, planted)) * .33, .9, bar * .22)
      return seeds.map((seed, i) => {
        const row = rows.find(item => item.id === seed.project)
        // Seeds without a project sit this one out.
        if (!row) return { x: b.x + b.w / 2, y: b.y + b.h, s: 2, c: '#f0d999', a: 0, d: 0 }
        const before = used[row.id] ?? 0
        used[row.id] = before + seed.minutes
        return { x: b.x + clamp((before + seed.minutes / 2) / row.minutes * row.w, min(s + 1, row.w / 2), max(row.w - s - 1, row.w / 2)), y: row.y + 26 + bar * (.2 + noise(i) * .6), s, c: '#f0d999', a: 1, d: .2 + rows.indexOf(row) * .12 + before / row.minutes * .8 }
      })
    },
    hours: b => {
      const p = clock(b), bins = seeds.map(seed => floor(seed.start / 20)), size = Array<number>(72).fill(0), used = Array<number>(72).fill(0)
      bins.forEach(bin => { size[bin]++ })
      const gap = min(p.r * .042, p.r * .57 / max(...size))
      return seeds.map((seed, i) => {
        const a = hourAngle((bins[i] + .5) / 3), r = p.r * .36 + used[bins[i]]++ * gap
        return { x: p.x + cos(a) * r, y: p.y + sin(a) * r, s: min(gap * .46, p.r * .017), c: floor(seed.start / 60) === summary.hour ? '#e58673' : '#e8c46f', a: 1, d: .2 + seed.start / 1440 * 1.7 }
      })
    },
    vine: b => {
      const row = b.h / 12, gap = min(row * .13, 7), used: Record<number, number> = {}
      return seeds.map(seed => {
        const p = onVine(b, seed.day), i = used[seed.day] = (used[seed.day] ?? -1) + 1, ripe = inStreak(seed.day)
        const step = min(gap, row * .72 / perDay[seed.day])
        return { x: p.x, y: p.y - row * (ripe ? .3 : .13) - i * step, s: gap * .42, c: ripe ? theme.ripe : theme.seed, a: 1, d: .1 + seed.day / 365 * 2 }
      })
    },
    minute: b => {
      const p = minutes(b), used: Record<number, number> = {}, spread = p.r * .86 / sqrt(max(summary.finished, 40))
      let done = 0
      return seeds.map((seed, i) => {
        if (seed.stopped) {
          const level = used[seed.minutes] = (used[seed.minutes] ?? -1) + 1
          const weak = summary.weak && abs(seed.minutes - summary.weak.minute) < 2
          return { x: b.x + 8 + seed.minutes * p.bar, y: p.base - 8 - level * p.gap, s: max(1.6, min(p.gap * .45, p.bar * .47)), c: weak ? '#ffffff' : '#f0d999', a: 1, d: .3 + min(seed.minutes / 60, 2) * 1.2 + level * min(.03, .9 / tallest) }
        }
        // The stopwatch has no end to miss, so those seeds sit this one out.
        if (seed.plan === null) return { x: p.x, y: p.y, s: 2, c: '#f0d999', a: 0, d: 0 }
        const a = done * GOLDEN, r = spread * sqrt(done++)
        return { x: p.x + cos(a) * r, y: p.y + sin(a) * r, s: min(spread * .62, 8), c: '#f0d999', a: 1, d: .1 + noise(i) * .6 }
      })
    },
    company: b => {
      company = clusters(b)
      const used: Record<number, number> = {}
      return seeds.map((seed, i) => {
        const p = company.find(group => group.who === seed.who) ?? company[0], k = used[seed.who] = (used[seed.who] ?? -1) + 1
        const step = min(p.r * .8 / sqrt(p.count), 26), a = k * GOLDEN, r = step * sqrt(k + .3)
        return { x: p.x + cos(a) * r, y: p.y + sin(a) * r, s: min(step * .55, 9), c: '#f0d999', a: 1, d: .1 + seed.who * .12 + noise(i) * .5 }
      })
    },
    packet: b => { const p = packet(b); return seeds.map((_, i) => ({ x: p.x + p.w * (.3 + .4 * noise(i)), y: p.y + 10, s: 4, c: theme.seed, a: 1, gone: true, d: .7 + noise(i + .5) * 1.3 })) },
  }

  const grid = (p: Box & { base: number }, { step, top }: { step: number; top: number }) => {
    for (let value = 0; value <= top; value += step) {
      const y = p.base - value / top * p.h
      if (value) { g.fillStyle = theme.shadow; block(p.x, y, p.w, px) }
      label(g, labels.axis(value), p.x - 7, y, theme.ink, 11, 'right')
    }
  }
  const draw: Record<SceneId, (b: Box, t: number) => void> = {
    wind: (b, t) => {
      const c = g, p = dial(b), R = p.r, x = p.x + (auto && !reduced ? sin(t * 70) * 1.6 : 0), y = p.y
      // A short sway hints that the scale moves.
      const w = wind + (!drag && !auto && !reduced && t < 9 ? .35 * max(0, sin(t * 1.6)) : 0)
      c.fillStyle = theme.shadow; c.beginPath(); c.ellipse(p.x, y + R * .88, R * .85, R * .1, 0, 0, TAU); c.fill()
      tomato(c, x, y, R, red, { ribs: true, turn: w * PI / 6 })
      // The band is projected from a cylinder, with months in place of minutes.
      const edge = (f: number, down: number) => y + R * (.1 + down) + R * .17 * cos(f)
      c.fillStyle = '#fbfaf5'; c.beginPath()
      for (let i = -30; i <= 30; i++) { const f = i / 60 * PI; c.lineTo(x + sin(f) * R * 1.02, edge(f, 0)) }
      for (let i = 30; i >= -30; i--) { const f = i / 60 * PI; c.lineTo(x + sin(f) * R * .96, edge(f, .26)) }
      c.fill()
      for (let i = 0; i < 60; i++) {
        const f = ((i / 5 - (11 - w)) * PI / 6 % TAU + TAU) % TAU, k = cos(f)
        if (k < .05) continue
        const X = x + sin(f) * R * 1.01, major = i % 5 === 0
        c.strokeStyle = '#303a32'; c.lineWidth = (major ? 3 : 1.5) * k + .3
        c.beginPath(); c.moveTo(X, edge(f, .01)); c.lineTo(X, edge(f, major ? .075 : .045)); c.stroke()
        if (major && k > .2) { c.save(); c.translate(X, edge(f, .165)); c.scale(k, 1); label(c, labels.months[i / 5], 0, 0, '#303a32', R * .072, 'center', true); c.restore() }
      }
      c.fillStyle = '#fbfaf5'; c.beginPath(); c.moveTo(x, edge(0, -.015)); c.lineTo(x - R * .05, edge(0, -.12)); c.lineTo(x + R * .05, edge(0, -.12)); c.fill()
    },
    slice: (b, t) => {
      const c = g, { r: R, x, y, wedges } = cut(b), z = .86 + .14 * pop(t / .9)
      c.save(); c.translate(x, y); c.scale(z, z)
      c.fillStyle = '#983e32'; lobed(c, 0, 0, R * .975, 1, 1, .009); c.fill()
      c.fillStyle = '#d2705d'; lobed(c, 0, 0, R * .945, 1, 1, .009); c.fill()
      c.fillStyle = '#e8a695'; lobed(c, 0, 0, R * .8, 1, 1, .006, 12); c.fill()
      wedges.forEach(([from, to], m) => {
        const p = ease((t - .15 - m * .06) / .6)
        if (!p) return
        const line = R * .035, outer = R * .77 * p, inner = min(R * .33, outer), middle = (from + to) / 2, half = (to - from) / 2
        const wide = max(half - line * .75 / outer, .004), narrow = max(half - line * .75 / inner, .004)
        c.fillStyle = c.strokeStyle = TOMATO; c.lineWidth = line; c.lineJoin = 'round'
        c.beginPath(); c.arc(0, 0, outer, middle - wide, middle + wide); c.arc(0, 0, inner, middle + narrow, middle - narrow, true); c.closePath(); c.fill(); c.stroke()
        // Slivers of empty months are too narrow for a name.
        if (half * 2 * R * .872 > 24) label(c, labels.months[m], cos(middle) * R * .872, sin(middle) * R * .872, '#fbfaf5')
      })
      c.fillStyle = '#d2705d'; lobed(c, 0, 0, R * .25, 1, 1, .09, 12); c.fill()
      c.fillStyle = '#f3e5de'; lobed(c, 0, 0, R * .13, 1, 1, .12, 6); c.fill()
      c.restore()
      if (t < .45 && !reduced) {
        const p = t / .45
        c.strokeStyle = '#fff'; c.lineWidth = 7 * (1 - p); c.beginPath()
        c.moveTo(x + R * 1.3 * (1 - p * 2), y - R * 1.3 * (1 - p * 2)); c.lineTo(x + R * 1.3, y - R * 1.3); c.stroke()
      }
    },
    year: (b, t) => {
      const c = g, p = plot(b), slot = p.w / 12
      grid(p, weekScale)
      summary.weeks.forEach((minutes, w) => {
        const bar = weekBar(b, w), h = minutes / weekScale.top * p.h * ease((t - .1 - w / 52 * 1.4) / .6)
        if (h > 0) blocks.push({ x: bar.x, y: p.base - max(h, 2), w: bar.w, h: max(h, 2), color: weekIsTop(w) ? TOMATO : '#647b5b', old: writingOld })
      })
      c.fillStyle = theme.ink; block(p.x, p.base, p.w, px)
      labels.months.forEach((name, m) => {
        const top = m === summary.topMonth
        if (slot < 30 && m % 2 !== summary.topMonth % 2) return
        label(c, name, p.x + (MONTH_START[m] + MONTH_DAYS[m] / 2) / 365 * p.w, p.base + 16, top ? theme.ripe : theme.ink)
      })
      const shown = ease((t - 1.5) / .5), from = p.x + topFrom / 365 * p.w, to = p.x + topTo / 365 * p.w
      if (!shown) return
      c.fillStyle = TOMATO; block(from, p.y - 10, (to - from) * shown, px)
      c.globalAlpha = shown
      label(c, labels.duration(summary.months[summary.topMonth]), clamp((from + to) / 2, p.x + 30, p.x + p.w - 30), p.y - 22, theme.ripe, 13)
      c.globalAlpha = 1
    },
    longest: (b, t) => {
      const c = g, p = line(b), x = p.x + p.w, height = summary.longest.minutes / lengthScale.top * p.h
      grid(p, lengthScale)
      c.fillStyle = theme.ink; block(p.x, p.base, p.w + 22, px)
      const typical = p.base - summary.typical / lengthScale.top * p.h
      if (n > 2 && summary.typical < summary.longest.minutes * .8) {
        c.fillStyle = '#879867'
        for (let X = p.x; X < x - 20; X += px * 4) block(X, typical - px / 2, px * 2, px)
        label(c, labels.usual, p.x + 4, typical - 12, theme.ink, 12, 'left')
      }
      // The longest session grows its own stalk.
      const grown = reduced ? 1 : ease((t - .9) / 1), top = p.base - height * grown
      if (!grown) return
      c.strokeStyle = '#647b5b'; c.lineWidth = px * 2; c.lineCap = 'round'
      c.beginPath(); c.moveTo(x, p.base); c.lineTo(x, top); c.stroke()
      c.fillStyle = '#879867'
      for (let i = 1; i < 5; i++) {
        const y = p.base - height * i / 5.5, k = clamp((y - top) / 40), side = i % 2 ? 1 : -1, size = min(20, height * .13) * k
        if (!k) continue
        c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + side * size * .4, y - size * .7, x + side * size, y - size * .4); c.quadraticCurveTo(x + side * size * .7, y + size * .2, x, y); c.fill()
      }
      const ripe = reduced ? 1 : pop((t - 1.5) / .5)
      if (t > 1.5 || reduced) tomato(c, x, top, 25 * ripe)
    },
    project: (b, t) => {
      const c = g, { rows, bar } = beds(b)
      rows.forEach((row, i) => {
        const name = row.name ?? labels.project, fits = floor((b.w - 80) / 8.5)
        label(c, name.length > fits ? name.slice(0, fits - 1) + '…' : name, b.x, row.y + 13, theme.ink, 13, 'left')
        label(c, labels.duration(row.minutes), b.x + b.w, row.y + 13, theme.ink, 13, 'right')
        c.fillStyle = i === 0 ? TOMATO : row.id === PROJECT_LIMIT ? theme.alone : '#647b5b'
        block(b.x, row.y + 26, row.w * ease((t - .1 - i * .1) / .7), bar)
      })
    },
    hours: (b, t) => {
      const c = g, { r: R, x, y } = clock(b)
      c.fillStyle = '#e8c46f'; c.beginPath(); c.arc(x, y, R * .29, PI, TAU); c.fill()
      c.fillStyle = theme.night; c.beginPath(); c.arc(x, y, R * .29, 0, PI); c.fill()
      label(c, labels.day, x, y - R * .12, '#303a32', max(9, R * .05), 'center', true)
      label(c, labels.night, x, y + R * .13, NIGHT_INK, max(9, R * .05), 'center', true)
      for (let h = 0; h < 24; h++) {
        const a = hourAngle(h), major = h % 6 === 0, end = R * (major ? .345 : .33)
        c.strokeStyle = NIGHT_INK; c.globalAlpha = major ? .9 : .35; c.lineWidth = 2
        c.beginPath(); c.moveTo(x + cos(a) * R * .31, y + sin(a) * R * .31); c.lineTo(x + cos(a) * end, y + sin(a) * end); c.stroke()
      }
      c.globalAlpha = 1
      for (let h = 0; h < 24; h += 3) label(c, `${h}:00`, x + cos(hourAngle(h)) * R, y + sin(hourAngle(h)) * R, NIGHT_INK)
      const p = (t - .2) / 1.7
      if (p > 0 && p < 1.15 && !reduced) {
        const a = hourAngle(min(p, 1) * 24)
        c.globalAlpha = clamp((1.15 - p) / .15); c.strokeStyle = TOMATO; c.lineWidth = 4; c.lineCap = 'round'
        c.beginPath(); c.moveTo(x + cos(a) * R * .31, y + sin(a) * R * .31); c.lineTo(x + cos(a) * R * .94, y + sin(a) * R * .94); c.stroke(); c.globalAlpha = 1
      }
    },
    vine: (b, t) => {
      const c = g, row = b.h / 12, grown = reduced ? 366 : (t - .1) / 2 * 365
      labels.months.forEach((name, i) => label(c, name, b.x, b.y + (i + .62) * row, theme.ink, 12, 'left'))
      c.lineJoin = c.lineCap = 'round'; c.strokeStyle = '#647b5b'; c.lineWidth = px * 2; c.beginPath()
      for (const p of vinePath(b)) { if (p[2] > grown) break; c.lineTo(p[0], p[1]) }
      c.stroke()
      c.fillStyle = '#879867'
      for (let d = 5; d < 365 && d <= grown; d += 9) {
        const k = pop((grown - d) / 22), p = onVine(b, d), side = d % 2 ? 1 : -1
        c.save(); c.translate(p.x, p.y); c.rotate(side * .6 + PI / 2 + (reduced ? 0 : sin(t * 1.3 + d) * .08)); c.scale(k, k)
        c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(row * .18, -row * .26, row * .44, 0); c.quadraticCurveTo(row * .18, row * .26, 0, 0); c.fill(); c.restore()
      }
      if (hasStreak) for (let d = streakFrom; d <= streakTo; d++) {
        const after = t - .5 - d / 365 * 2
        if (after <= 0 && !reduced) break
        const p = onVine(b, d), r = min(row * .24, (b.w - 60) / 31 * .55) * (reduced ? 1 : pop(after / .5))
        if (r > 0) tomato(c, p.x, p.y + r * .3, r, ['#d2705d', TOMATO, '#983e32'])
      }
    },
    minute: (b, t) => {
      const c = g, p = minutes(b)
      c.fillStyle = '#983e32'; lobed(c, p.x, p.y, p.r * pop(t / .8)); c.fill()
      label(c, labels.finished(summary.finished), p.x, p.y + p.r + 18, TOMATO_INK, 15)
      if (summary.weak) {
        const h = (tallest + 1.4) * p.gap * ease((t - 1.2) / .6)
        c.fillStyle = '#983e32'; c.fillRect(b.x + 8 + (summary.weak.minute - 1.7) * p.bar, p.base - h, p.bar * 3.4, h)
      }
      c.strokeStyle = TOMATO_INK; c.lineWidth = 3; c.lineCap = 'round'
      c.beginPath(); c.moveTo(b.x + 6, p.base); c.lineTo(b.x + 6 + (b.w - 12) * ease(t), p.base); c.stroke()
      const step = lastMinute / (b.w < 460 ? 3 : 6)
      for (let m = 0; m <= lastMinute; m += step) label(c, m === 0 ? labels.start : m === lastMinute ? labels.minutes(m) : String(m), b.x + 8 + m * p.bar, p.base + 20, TOMATO_INK, 13, m === 0 ? 'left' : m === lastMinute ? 'right' : 'center')
    },
    company: (b, t) => {
      const c = g
      company.forEach((p, i) => {
        const grown = reduced ? 1 : pop((t - .1 - i * .1) / .8)
        if (t < .1 + i * .1 && !reduced) return
        c.fillStyle = p.who === ALONE ? theme.alone : p.who === OTHERS ? '#647b5b' : TOMATO
        lobed(c, p.x, p.y, p.r * grown, 1.02, .98, .012); c.fill()
        if (p.who < OTHERS) stem(c, p.x, p.y - p.r * .95 * grown, p.r * .3 * grown, reduced ? 0 : sin(t + i) * .12)
        label(c, labels.group(p.who, p.name, p.minutes), p.x, p.y + p.r + 16, theme.ink, 13)
      })
    },
    packet: () => {},
  }

  function measure() {
    if (W >= 680) box = { x: W * .45, y: 26, w: W * .51, h: H - 50 }
    else {
      const y = text.offsetTop + text.offsetHeight + 12
      box = { x: 20, y, w: W - 40, h: max(120, H - y - 16) }
    }
    onLayout(packet(box))
  }
  function aim(still: boolean) {
    flights = place[current](box).map((to, i) => {
      const last = flights[i] as Flight | undefined
      const from = { ...to, ...(last ? { x: last.x, y: last.y, s: last.s, a: last.gone && !to.gone ? 0 : last.a } : { a: 0 }) }
      return { ...from, c: to.c, seed: seeds[i], from: still && !to.gone ? to : from, to, bend: (noise(i) - .5) * .5 }
    })
  }
  const forget = () => { if (hot) { hot = null; onHover(null) } }
  function resize() {
    W = stage.clientWidth; H = stage.clientHeight
    if (!W || !H) return
    dpr = min(devicePixelRatio || 1, 2); px = W < 600 ? 2 : 3
    scenery.width = Math.ceil(W / px); scenery.height = Math.ceil(H / px)
    scenery.style.width = scenery.width * px + 'px'; scenery.style.height = scenery.height * px + 'px'
    front.width = W * dpr; front.height = H * dpr; front.style.width = W + 'px'; front.style.height = H + 'px'
    forget(); measure(); aim(true)
  }
  function go(id: SceneId, still = false) {
    previous = still || id === current ? null : current
    oldBox = box; current = id; since = performance.now(); auto = drag = null; wind = 0
    forget(); measure(); aim(still)
  }
  function turn(now: number) {
    if (!auto) { if (!drag && wind) wind = wind < .01 ? 0 : wind * .85; return }
    const p = (now - auto.at) / 1000
    if (auto.up) {
      wind = mix(auto.from, 11, inOut(p / .9))
      if (p >= .95 || reduced) auto = { at: now, from: 11, up: false }
      return
    }
    const left = auto.from * (1 - clamp(p / 1.3))
    wind = mix(left, round(left), .6)
    if (p >= 1.3 || reduced) { auto = null; wind = 0; onOpen() }
  }
  function frame(now: number) {
    if (disposed) return
    request = requestAnimationFrame(frame)
    if (!W || !H) return
    turn(now)
    const t = reduced ? 99 : max(0, (now - since) / 1000), wipe = previous && !reduced ? inOut(t / .85) : 1
    written = []; blocks = []
    g.setTransform(1 / px, 0, 0, 1 / px, 0, 0)
    if (previous && wipe < 1) {
      g.fillStyle = theme.fields[previous]; g.fillRect(0, 0, W + 9, H + 9)
      writingOld = true; draw[previous](oldBox, 99); writingOld = false
      const cx = box.x + box.w / 2, cy = box.y + box.h / 2
      g.save(); lobed(g, cx, cy, wipe * Math.hypot(max(cx, W - cx), max(cy, H - cy)) * 1.12, 1, 1, .06, 7, t * 3); g.clip()
    }
    g.fillStyle = theme.fields[current]; g.fillRect(0, 0, W + 9, H + 9)
    draw[current](box, t)
    if (previous && wipe < 1) g.restore()
    else previous = null
    snap(g, scenery.width, scenery.height)

    q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, front.width, front.height); q.textBaseline = 'middle'
    q.setTransform(dpr, 0, 0, dpr, 0, 0)
    for (const item of blocks) {
      q.globalAlpha = item.old ? clamp(1 - wipe * 3) : clamp((wipe - .6) / .4)
      q.fillStyle = item.color; q.fillRect(item.x, item.y, item.w, item.h)
    }
    for (const item of written) {
      const alpha = item.alpha * (item.old ? clamp(1 - wipe * 3) : clamp((wipe - .6) / .4)), k = dpr * px, m = item.m
      if (alpha < .02) continue
      q.setTransform(m.a * k, m.b * k, m.c * k, m.d * k, m.e * k, m.f * k)
      q.globalAlpha = alpha; q.font = item.font; q.textAlign = item.align; q.fillStyle = item.color; q.fillText(item.text, item.x, item.y)
    }
    q.setTransform(dpr, 0, 0, dpr, 0, 0)
    for (const o of flights) {
      const { from, to } = o, p = reduced || from === to ? 1 : inOut((t - to.d) / .95)
      const curve = sin(p * PI) * o.bend, dx = to.x - from.x, dy = to.y - from.y
      o.x = from.x + dx * p - dy * curve; o.y = from.y + dy * p + dx * curve; o.s = mix(from.s, to.s, p)
      o.a = to.gone ? (p >= 1 ? 0 : from.a) : mix(from.a, to.a, min(1, p * 3)); o.gone = to.gone
      if (o.a < .02) continue
      q.globalAlpha = o.a; q.fillStyle = o === hot ? '#fff' : to.c
      q.beginPath(); q.arc(o.x, o.y, max(.9, o.s * (o === hot ? 1.75 : 1.02)), 0, TAU); q.fill()
      if (o === hot) { q.lineWidth = 2; q.strokeStyle = '#303a32'; q.stroke() }
    }
    q.globalAlpha = 1
  }

  resize()
  request = requestAnimationFrame(frame)
  return {
    go, resize,
    windUp: () => { if (!auto && current === 'wind') auto = { at: performance.now(), from: wind, up: true } },
    grab: (x: number, y: number) => {
      if (current !== 'wind' || auto || x < box.x || y < box.y) return false
      drag = { x, wind }
      return true
    },
    pull: (x: number) => { if (drag) wind = clamp(drag.wind + (x - drag.x) / (min(box.w, box.h) * .085), 0, 11) },
    release: () => {
      if (!drag) return
      drag = null
      if (wind > 3) auto = { at: performance.now(), from: wind, up: false }
    },
    grabbable: (x: number, y: number) => current === 'wind' && x > box.x && y > box.y,
    probe: (x: number, y: number) => {
      let near: Flight | null = null, best = 225
      if (current !== 'wind' && current !== 'packet') for (const o of flights) {
        const d = (o.x - x) ** 2 + (o.y - y) ** 2
        if (o.a > .5 && d < best) { best = d; near = o }
      }
      if (near === hot) return
      hot = near
      onHover(near ? { seed: (near as Flight).seed, x: (near as Flight).x, y: (near as Flight).y } : null)
    },
    forget,
    destroy: () => { disposed = true; cancelAnimationFrame(request) },
  }
}
export type SliceScene = NonNullable<ReturnType<typeof createSliceScene>>
