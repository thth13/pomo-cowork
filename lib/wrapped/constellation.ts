// 320 × 190 sky coordinates shared by the animated SVG and the exported card.
// A sunflower layout keeps dense years readable. Each day's minutes influence
// its radius and brightness. Join up to seven brightest stars in date order.
export function constellation(weights: number[]) {
  const peak = Math.max(...weights, 1)
  const anchors = new Set(weights.map((_, i) => i).sort((a, b) => weights[b] - weights[a] || a - b).slice(0, 7))
  const phase = weights.reduce((sum, m, i) => sum + m * (i + 1), 0) % 360 * Math.PI / 180
  const points = weights.map((minutes, i) => {
    const angle = phase + i * Math.PI * (3 - Math.sqrt(5))
    const strength = Math.sqrt(minutes / peak)
    const distance = weights.length === 1 ? 0 : Math.sqrt((i + .6) / weights.length) * (.85 + strength * .15)
    return {
      x: 160 + Math.cos(angle) * 148 * distance,
      y: 95 + Math.sin(angle) * 84 * distance,
      radius: anchors.has(i) ? 4 + strength * 4 : .85 + strength * 1.6,
      opacity: anchors.has(i) ? 1 : .28 + strength * .65,
      anchor: anchors.has(i),
    }
  })
  return { points, path: points.filter(p => p.anchor) }
}

export const starShape = [[0,-1],[.21,-.23],[.85,0],[.21,.23],[0,1],[-.21,.23],[-.85,0],[-.21,-.23]]
