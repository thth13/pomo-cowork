'use client'

import { useEffect, useRef } from 'react'

// Render a single tapered streak once. Every drop travels along the same slant.
function rainStreak() {
  const sprite = document.createElement('canvas')
  sprite.width = 12
  sprite.height = 96
  const ctx = sprite.getContext('2d')
  if (!ctx) return sprite
  const shine = ctx.createLinearGradient(0, 0, 0, 96)
  shine.addColorStop(0, 'transparent')
  shine.addColorStop(.8, '#bfedff')
  shine.addColorStop(1, '#f1fdff')
  ctx.fillStyle = shine
  ctx.beginPath()
  ctx.moveTo(10, 0)
  ctx.lineTo(4, 94)
  ctx.quadraticCurveTo(2, 98, 0, 94)
  ctx.fill()
  return sprite
}

export default function Rainfall() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    const streak = rainStreak()
    let width = 0
    let height = 0
    let frame = 0
    let previous = 0

    function makeDrop() {
      const depth = Math.random()
      const x = Math.random() * (width + height / 12) - height / 12
      const ground = .68 + Math.random() * .32
      // The road widens towards the lower corners. Only rain hitting it makes rings.
      const onRoad = Math.abs(x / width - .5) < (ground - .59) && Math.random() < .4
      const length = 10 + depth * 24
      return {
        x, y: 0, length, speed: 420 + depth * 680,
        opacity: .28 + depth * .45,
        end: onRoad ? height * ground : height + length,
        ripple: 0,
      }
    }

    let drops: ReturnType<typeof makeDrop>[] = []
    const resize = new ResizeObserver(() => {
      width = canvas.clientWidth
      height = canvas.clientHeight
      const ratio = Math.min(window.devicePixelRatio, 1.5)
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      ctx.scale(ratio, ratio)
      ctx.strokeStyle = '#b9efff'
      const count = Math.min(600, Math.round(width * height / 2650))
      drops = Array.from({ length: count }, () => {
        const drop = makeDrop()
        drop.y = Math.random() * drop.end
        return drop
      })
    })

    const draw = (now: number) => {
      const elapsed = Math.min((now - previous) / 1000, .04)
      previous = now
      ctx.clearRect(0, 0, width, height)
      for (let i = 0; i < drops.length; i++) {
        const d = drops[i]
        d.y += d.speed * elapsed
        if (d.y < d.end) {
          const x = d.x + (d.end - d.y) / 12
          ctx.globalAlpha = d.opacity
          ctx.drawImage(streak, x, d.y - d.length, d.length / 8, d.length)
        } else if (d.end <= height && d.ripple < 1) {
          const radius = (2 + d.ripple * 17) * (d.end / height)
          ctx.globalAlpha = .55 * (1 - d.ripple)
          ctx.beginPath()
          ctx.ellipse(d.x, d.end, radius, radius * .18, 0, 0, Math.PI * 2)
          ctx.stroke()
          d.ripple += elapsed * 2.5
        } else {
          drops[i] = makeDrop()
        }
      }
      frame = requestAnimationFrame(draw)
    }

    const visibility = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame)
      if (entry.isIntersecting) {
        previous = performance.now()
        frame = requestAnimationFrame(draw)
      }
    })
    resize.observe(canvas)
    visibility.observe(canvas)
    return () => {
      resize.disconnect()
      visibility.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [])

  return <canvas className="rainfall" ref={ref} aria-hidden="true" />
}
