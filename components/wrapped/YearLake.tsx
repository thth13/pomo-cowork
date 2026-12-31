import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'framer-motion'
import { lakeSkies, paintLake } from '@/lib/wrapped/lake'

export default function YearLake({ sky }: { sky: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const reduced = useReducedMotion()
  const elapsed = useRef(0)
  const palette = useRef(lakeSkies[sky])
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d', { alpha: false })
    if (!canvas || !ctx) return
    let last = performance.now(), frame = 0
    const start = elapsed.current, from = palette.current, to = lakeSkies[sky]
    const draw = () => {
      const progress = reduced ? 1 : Math.min(1, (elapsed.current - start) / .85)
      palette.current = progress === 1 || from === to ? to : from.map((hex, i) => {
        const channel = (s: string, n: number) => parseInt(s.slice(n, n + 2), 16)
        return '#' + [1, 3, 5].map(n => Math.round(channel(hex, n) * (1 - progress) + channel(to[i], n) * progress)
          .toString(16).padStart(2, '0')).join('')
      })
      paintLake(ctx, palette.current, elapsed.current, sky === 7)
    }
    const resize = new ResizeObserver(() => {
      canvas.width = Math.max(112, Math.round(256 * canvas.clientWidth / Math.max(canvas.clientHeight, 1)))
      draw()
    })
    resize.observe(canvas)
    const tick = (now: number) => {
      if (now - last >= 50) {
        elapsed.current += Math.min(100, now - last) / 1000
        last = now
        draw()
      }
      frame = requestAnimationFrame(tick)
    }
    draw()
    if (!reduced) frame = requestAnimationFrame(tick)
    return () => { resize.disconnect(); cancelAnimationFrame(frame) }
  }, [sky, reduced])
  return <canvas ref={ref} width={220} height={256} className="year-lake" aria-hidden="true" />
}
