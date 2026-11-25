type Point = { x: number; y: number }
type Bounds = { left: number; top: number; right: number; bottom: number }

const gap = 8

export function placeWorkspaceWindow(
  preferred: Point,
  width: number,
  height: number,
  area: Bounds,
  occupied: Bounds[],
): Point {
  const maxX = Math.max(area.left, area.right - width)
  const maxY = Math.max(area.top, area.bottom - height)
  const clampX = (x: number) => Math.max(area.left, Math.min(x, maxX))
  const clampY = (y: number) => Math.max(area.top, Math.min(y, maxY))
  const origin = { x: clampX(preferred.x), y: clampY(preferred.y) }
  if (!occupied.length) return origin

  // Combine horizontal and vertical edges so a gap bounded by different
  // windows can be found, even when it fits the new window exactly.
  const xs = new Set([origin.x, area.left, maxX])
  const ys = new Set([origin.y, area.top, maxY])
  for (const { left, top, right, bottom } of occupied) {
    for (const x of [left - width - gap, left - width, right, right + gap]) xs.add(clampX(x))
    for (const y of [top - height - gap, top - height, bottom, bottom + gap]) ys.add(clampY(y))
  }

  let best = origin
  let bestOverlap = Infinity
  let bestClearance = false
  let bestDistance = Infinity
  for (const x of Array.from(xs)) {
    for (const y of Array.from(ys)) {
      let overlap = 0
      let clearance = true
      for (const rect of occupied) {
        const dx = Math.min(x + width, rect.right) - Math.max(x, rect.left)
        const dy = Math.min(y + height, rect.bottom) - Math.max(y, rect.top)
        overlap += Math.max(0, dx) * Math.max(0, dy)
        if (dx > -gap && dy > -gap) clearance = false
      }
      const distance = (x - origin.x) ** 2 + (y - origin.y) ** 2
      if (overlap < bestOverlap || (overlap === bestOverlap && (
        (clearance && !bestClearance) || (clearance === bestClearance && distance < bestDistance)
      ))) {
        best = { x, y }
        bestOverlap = overlap
        bestClearance = clearance
        bestDistance = distance
      }
    }
  }
  return best
}
