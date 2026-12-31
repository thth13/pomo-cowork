// A small pixel stage shared by the story and the offline share poster.
// Draw at a fixed vertical resolution. A wider screen reveals more shoreline.
export const lakeSkies = [
  ['#131234', '#403578', '#b36aab', '#ffae83', '#ffe5a9'],
  ['#0e1d40', '#254b77', '#5296ac', '#ffb798', '#fff1bf'],
  ['#231540', '#603476', '#ce5683', '#ff9d68', '#ffe296'],
  ['#151633', '#324083', '#7776ce', '#ed9faf', '#ffebba'],
  ['#0b2036', '#205065', '#409886', '#9cd9aa', '#fff6c2'],
  ['#111535', '#303872', '#8060aa', '#efa1ad', '#ffeda6'],
  ['#241339', '#733261', '#d95a73', '#ffb262', '#ffecac'],
  ['#0a102e', '#252762', '#6455ac', '#ef91ab', '#ffdf99'],
]

const hash = (i: number) => {
  const n = Math.sin(i * 632.31 + 17) * 45678.9
  return n - Math.floor(n)
}
const wave = (t: number) => .5 + Math.sin(t) * .5

export function paintLake(ctx: CanvasRenderingContext2D, sky: string[], t: number, finale: boolean) {
  const w = ctx.canvas.width, h = ctx.canvas.height, mid = Math.floor(w / 2)
  const horizon = 187
  const box = (x: number, y: number, width: number, height: number, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height))
  }
  const disk = (x: number, y: number, r: number, color: string) => {
    for (let dy = -r; dy <= r; dy++) {
      const d = Math.round(Math.sqrt(r * r - dy * dy))
      box(x - d, y + dy, d * 2 + 1, 1, color)
    }
  }
  const gradient = ctx.createLinearGradient(0, 0, 0, h)
  const stops = [0, .42, .565, .67, .748, .75, .8, .9, 1]
  ;[...sky, sky[2], sky[1], '#13132e', '#090e24'].forEach((color, i) => gradient.addColorStop(stops[i], color))
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, w, h)

  // Stars and an occasional shooting star.
  for (let i = 0; i < w * .62; i++) {
    const x = hash(i) * w, y = hash(i + 590) * 144
    const glow = wave(t * 2.8 + i * 18)
    ctx.globalAlpha = .16 + glow * .58
    box(x, y, 1, 1, '#fff6dc')
    if (i % 9 === 0 && glow > .65) {
      box(x - 1, y, 3, 1, '#fff2b8')
      box(x, y - 1, 1, 3, '#fff2b8')
    }
  }
  const flight = (t + .1) % 6
  for (let i = 0; i < 25 && flight < 1.35; i++) {
    ctx.globalAlpha = (1 - i / 25) * Math.sin(flight / 1.35 * Math.PI)
    box(w * .83 - flight * 86 + i, 12 + flight * 34 - i * .4, 1, 1, '#fff3ce')
  }
  ctx.globalAlpha = 1
  if (finale) {
    for (let i = 0; i < 4; i++) {
      const f = (t * .56 + .26 * i) % 1
      const x = w * [.14, .85, .21, .78][i], y = [127, 53, 40, 132][i]
      const color = ['#ffe282', '#ffafa4', '#91fff4', '#ffe2ac'][i]
      if (f < .2) box(x, y + 140 * (.2 - f), 1, 3, color)
      else for (let j = 0; j < 24; j++) {
        const radius = (1 - Math.pow(1 - (f - .2) / .8, 4)) * (j % 2 ? 20 : 12)
        for (let tail = 0; tail < 4; tail++) {
          const d = radius * (1 - tail * .075)
          ctx.globalAlpha = Math.min(1, (1 - f) * 2.5) * (1 - tail / 4)
          box(x + Math.cos(j * Math.PI / 12) * d, y + Math.sin(j * Math.PI / 12) * d + f * f * 12, 1, 1, color)
        }
      }
      ctx.globalAlpha = 1
    }
  }
  const sunY = 160 + Math.round(Math.sin(t * .32) * 2)
  for (let r = 34; r > 15; r -= 5) disk(mid, sunY, r, '#ffd58914')
  disk(mid, sunY, 15, sky[4])
  for (let i = 0; i < 16; i++) {
    const x = (hash(i * 3) * (w + 65) + t * (1 + i % 3)) % (w + 65) - 42
    const y = 132 + hash(i * 11) * 34
    box(x, y, 18 + hash(i) * 23, 1, '#ffddd265')
    box(x + 7, y - 1, 8 + hash(i) * 8, 1, '#ffddd240')
  }

  // Three ridgelines, with snow catching the light on the inward faces.
  for (let layer = 0; layer < 3; layer++) {
    const color = ['#76609f', '#393969', '#222451'][layer]
    for (let x = 0; x < w; x++) {
      const u = x - mid + Math.sin(.22 * t + layer) * (1 + layer)
      const steepness = Math.min(1, Math.abs(u) / (mid * .85))
      const ridge = Math.abs(Math.sin(u * .041 + layer * 9)) * 13 + Math.abs(Math.cos(u * .091 + layer)) * 4
      const y = Math.min(horizon, Math.round(181 - steepness * (31 - layer * 6) + layer * 6 - ridge + hash(x) * 2))
      box(x, y, 1, horizon - y, color)
      if (layer === 0 && y < 154) box(x, y, 1, (154 - y) * (.2 + .36 * wave(u * .28)) + hash(x) * 2, '#edafbc')
      if (layer === 2 && y < horizon - 2) {
        box(x, y - hash(x * 3) * 4, 1, 6, color)
        if (x % 4 === 0 && hash(x) > .67) box(x, 184 - hash(x + 1) * 3, 1, 1, '#ffc986')
      }
    }
  }
  // Reflections travel at different speeds across the water.
  for (let i = 0; i < w; i++) {
    const y = horizon + hash(i) * 33
    const x = i % 3 ? hash(i * 2) * w : mid + (hash(i * 2) - .5) * (16 + (y - horizon) * 1.4)
    ctx.globalAlpha = .18 + wave(i + t * 3) * .6
    box(x + Math.sin(t + i) * 2, y, 1 + hash(i * 5) * 6, 1, i % 3 ? '#a18ec5' : sky[4])
  }
  ctx.globalAlpha = 1
  const pine = (x: number, y: number, size: number, color: string) => {
    box(x - 1, y - size, 2, size, color)
    for (let j = 0; j < size * .9; j += 2) {
      const radius = j * .19 * (.76 + .42 * ((j % 10) / 10)) + hash(j + x)
      box(x - radius, y - size + j, radius * 2, 2, color)
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 24; i++) {
      const x = (side > 0 ? w : 0) - side * i * mid * .024
      const y = 198 - (23 - i) * .45
      box(x - 5, y - 2, 10, 5, '#141937')
      pine(x, y, (24 - i) * (.45 + hash(i + side) * 1.4), '#141937')
    }
    for (let i = 0; i < 7; i++) pine(side > 0 ? w - i * 4 : i * 4, 221, (8 - i) * (6 + hash(i + side) * 6), '#0c112a')
  }

  // Shoreline, lit cabin and a little tomato watching the lake.
  for (let x = 0; x < w; x++) {
    const y = 221 - Math.pow((x - mid) / mid, 2) * 17 - hash(x) * 3
    box(x, y, 1, h - y, '#0b1028')
    if (hash(x * 2) > .56) box(x, y - 1, 1, 2, '#474170')
  }
  const cabin = mid - Math.round(mid * .57)
  box(cabin - 10, 195, 21, 18, '#251933')
  box(cabin - 7, 185, 3, 9, '#281e39')
  for (let i = 0; i < 11; i++) {
    box(cabin - i - 2, 186 + i, 2 * i + 5, 1, '#10132b')
    box(cabin + i, 186 + i, 3, 1, '#e48077')
  }
  for (const dx of [-7, 2]) {
    box(cabin + dx - 2, 197, 9, 10, '#f880612e')
    box(cabin + dx, 199, 5, 6, '#ffb361')
    box(cabin + dx + 2, 199, 1, 6, '#994747')
    box(cabin + dx, 201, 5, 1, '#994747')
  }
  for (let i = 0; i < 6; i++) {
    const d = (i * 3 + 4 * t) % 18
    ctx.globalAlpha = (1 - d / 18) * .5
    box(cabin - 7 + Math.sin(d / 3) * 2 + d / 3, 183 - d, 3 + d * .2, 2, '#ffe3d7')
  }
  ctx.globalAlpha = 1
  for (let i = 0; i < 8; i++) {
    box(mid - 14 - i, 202 + i * 3, 29 + i * 2, 3, '#1e1835')
    box(mid - 13 - i, 202 + i * 3, 27 + i * 2, 1, i < 3 ? '#b86371' : '#693e60')
  }
  const bob = Math.round(wave(t * 3))
  disk(mid, 202 + bob, 7, '#391931')
  disk(mid, 201 + bob, 6, '#e54444')
  disk(mid, 200 + bob, 5, '#ff6650')
  box(mid - 4, 198 + bob, 3, 1, '#ffb781')
  box(mid - 1, 192 + bob, 2, 5, '#355545')
  box(mid - 5, 193 + bob, 4, 2, '#99cf6c')
  box(mid + 1, 194 + bob, 4, 2, '#65ae61')
  box(mid - 6, 204 + bob, 13, 2, '#ffcf71')
  box(mid + 6, 205 + bob, 4, 2, '#ed8d53')
  box(mid + 10, 205 + Math.sin(t * 4), 4, 2, '#ffcb69')
  for (let i = 0; i < 25; i++) {
    ctx.globalAlpha = wave(i * 61 + t * 2)
    box(hash(i) * w + Math.sin(i + t) * 3, 196 + hash(i * 2) * 31 + Math.cos(i + t) * 3, 1, 1, '#ffda89')
  }
  ctx.globalAlpha = 1
}
