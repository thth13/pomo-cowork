export const dailyStoryStyles = [
  {
    id: 'print', name: { en: 'Risograph', es: 'Risografía' }, face: 'italic', summaryFirst: false,
    base: '#f7b9a6', paper: '#fff2ca', ink: '#392329', accent: '#995557', spot: '#e77b55',
  },
  {
    id: 'orbit', name: { en: 'Orbit', es: 'Órbita' }, face: 'sans', summaryFirst: true,
    base: '#171932', paper: '#242945', ink: '#f4efff', accent: '#aba5fc', spot: '#ffc489',
  },
  {
    id: 'herbarium', name: { en: 'Herbarium', es: 'Herbario' }, face: 'serif', summaryFirst: false,
    base: '#e9eddc', paper: '#faf7e9', ink: '#293d30', accent: '#456b4d', spot: '#95a967',
  },
  {
    id: 'receipt', name: { en: 'Receipt', es: 'Recibo' }, face: 'mono', summaryFirst: false,
    base: '#f6f3e9', paper: '#fffdf5', ink: '#282924', accent: '#58594e', spot: '#ae4931',
  },
  {
    id: 'blueprint', name: { en: 'Blueprint', es: 'Plano' }, face: 'mono', summaryFirst: false,
    base: '#184581', paper: '#103663', ink: '#f1f8ff', accent: '#91d8f4', spot: '#ffcc75',
  },
  {
    id: 'sunset', name: { en: 'Sunset', es: 'Atardecer' }, face: 'italic', summaryFirst: true,
    base: '#ffc9ac', paper: '#ffe5c3', ink: '#552b43', accent: '#aa4555', spot: '#ff9b37',
  },
  {
    id: 'arcade', name: { en: 'Arcade', es: 'Arcade' }, face: 'mono', summaryFirst: true,
    base: '#221633', paper: '#332145', ink: '#fff2fd', accent: '#ff8eae', spot: '#9be9ac',
  },
  {
    id: 'bauhaus', name: { en: 'Bauhaus', es: 'Bauhaus' }, face: 'heavy', summaryFirst: true,
    base: '#f3ce55', paper: '#f6f0dc', ink: '#202328', accent: '#b43d2a', spot: '#245b9b',
  },
  {
    id: 'ink', name: { en: 'Ink wash', es: 'Tinta' }, face: 'serif', summaryFirst: true,
    base: '#eeede7', paper: '#faf8f2', ink: '#272925', accent: '#59615c', spot: '#a54435',
  },
  {
    id: 'cassette', name: { en: 'Cassette', es: 'Casete' }, face: 'heavy', summaryFirst: false,
    base: '#d9c4eb', paper: '#f1e0ed', ink: '#35243f', accent: '#754369', spot: '#eb986d',
  },
] as const

export type DailyStoryStyle = (typeof dailyStoryStyles)[number]

// The style picker and poster use the same artwork, in a 96 × 64 coordinate space.
export function drawStoryArtwork(ctx: CanvasRenderingContext2D, style: DailyStoryStyle, x: number, y: number, width: number) {
  const { base, ink, accent, spot } = style
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  const oval = (x: number, y: number, rx: number, ry: number, color: string, angle = 0) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2)
    ctx.fill()
  }
  const line = (x1: number, y1: number, x2: number, y2: number, color: string, weight = 2) => {
    ctx.strokeStyle = color
    ctx.lineWidth = weight
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
  }
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(width / 96, width / 96)

  switch (style.id) {
    case 'print':
      oval(38, 32, 23, 23, spot)
      for (let row = -21; row <= 21; row += 3) {
        for (let col = -21; col <= 21; col += 3) {
          if (row * row + col * col <= 21 * 21) rect(58 + col + (row % 2) * .6, 31 + row, 1.5, 1.5, ink)
        }
      }
      break
    case 'orbit':
      oval(48, 32, 18, 18, accent)
      ctx.strokeStyle = spot
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.ellipse(48, 32, 37, 8, -.37, 0, Math.PI * 2)
      ctx.stroke()
      line(14, 10, 14, 18, ink, 1.5)
      line(10, 14, 18, 14, ink, 1.5)
      oval(77, 48, 2, 2, ink)
      oval(83, 9, 1.5, 1.5, spot)
      break
    case 'herbarium':
      ctx.strokeStyle = ink
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(22, 60)
      ctx.quadraticCurveTo(53, 44, 67, 7)
      ctx.stroke()
      oval(33, 43, 13, 5, accent, .65)
      oval(48, 43, 14, 5, spot, -.28)
      oval(46, 27, 12, 5, accent, .92)
      oval(63, 26, 12, 5, spot, -.43)
      oval(64, 12, 10, 4, accent, -1.03)
      break
    case 'receipt': {
      let cursor = 10
      for (const stripeWidth of [3, 1, 2, 4, 1, 3, 2, 1, 4, 2, 3, 1, 2, 3, 1, 4]) {
        rect(cursor, 14, stripeWidth, 34, ink)
        cursor += stripeWidth + 2
      }
      for (let i = 0; i < 8; i++) rect(10 + i * 10, 53, 5, 2, accent)
      rect(10, 7, 18, 2, spot)
      break
    }
    case 'blueprint':
      ctx.strokeStyle = ink
      ctx.lineWidth = 1.8
      ctx.beginPath()
      ctx.moveTo(24, 18)
      for (const [px, py] of [[49, 6], [74, 18], [74, 44], [49, 57], [24, 44], [24, 18], [49, 31], [74, 18]]) ctx.lineTo(px, py)
      ctx.moveTo(49, 31)
      ctx.lineTo(49, 57)
      ctx.stroke()
      ctx.setLineDash([2, 2])
      line(14, 18, 14, 45, accent, 1)
      line(50, 3, 50, 29, accent, 1)
      ctx.setLineDash([])
      line(11, 20, 17, 16, spot, 1)
      line(11, 47, 17, 43, spot, 1)
      break
    case 'sunset':
      oval(48, 28, 22, 22, spot)
      for (let i = 0; i < 4; i++) rect(24, 32 + i * 5, 48, 1 + i * .5, base)
      ctx.fillStyle = accent
      ctx.beginPath()
      ctx.moveTo(4, 53)
      ctx.quadraticCurveTo(26, 25, 49, 45)
      ctx.quadraticCurveTo(67, 58, 92, 35)
      ctx.lineTo(92, 56)
      ctx.lineTo(4, 56)
      ctx.fill()
      break
    case 'arcade': {
      const pixels = ['....gg...', '..g.gg...', '...ggg...', '..rrrrr..', '.rwrrrrr.', '.rrrrrrr.', '.rrrrrrr.', '..rrrrr..', '...rrr...']
      pixels.forEach((cells, row) => {
        Array.from(cells).forEach((cell, col) => {
          if (cell !== '.') rect(21 + col * 6, 4 + row * 6, 6, 6, cell === 'g' ? spot : cell === 'w' ? ink : accent)
        })
      })
      rect(10, 22, 4, 4, ink)
      rect(80, 39, 4, 4, spot)
      break
    }
    case 'bauhaus':
      rect(7, 4, 28, 28, accent)
      oval(49, 18, 14, 14, ink)
      rect(63, 4, 28, 28, spot)
      rect(35, 32, 28, 28, spot)
      ctx.fillStyle = ink
      ctx.beginPath()
      ctx.moveTo(7, 60)
      ctx.lineTo(35, 32)
      ctx.lineTo(35, 60)
      ctx.fill()
      ctx.fillStyle = accent
      ctx.beginPath()
      ctx.arc(63, 32, 28, 0, Math.PI / 2)
      ctx.lineTo(63, 32)
      ctx.fill()
      break
    case 'ink':
      ctx.strokeStyle = ink
      ctx.lineCap = 'round'
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.ellipse(46, 32, 23, 23, -.25, .6, 5.99)
      ctx.stroke()
      ctx.strokeStyle = accent
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.ellipse(45, 31, 26, 22, -.32, 1.5, 5.8)
      ctx.stroke()
      rect(72, 44, 9, 12, spot)
      rect(75, 47, 3, 6, style.paper)
      break
    case 'cassette':
      rect(6, 8, 84, 48, ink)
      rect(11, 13, 74, 31, spot)
      rect(11, 16, 74, 4, accent)
      rect(27, 25, 42, 14, ink)
      oval(27, 32, 10, 10, style.paper)
      oval(69, 32, 10, 10, style.paper)
      oval(27, 32, 4, 4, ink)
      oval(69, 32, 4, 4, ink)
      rect(30, 49, 36, 3, accent)
      break
  }
  ctx.restore()
}
