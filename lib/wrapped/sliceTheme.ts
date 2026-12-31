import { TOMATO, rgb, type SliceTheme } from './sliceScene'

const hex = (color: number[]) => '#' + color.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')
const mix = (a: string, b: string, t: number) => { const to = rgb(b); return hex(rgb(a).map((v, i) => v + (to[i] - v) * t)) }
const light = (color: string) => { const [r, g, b] = rgb(color); return r * .299 + g * .587 + b * .114 }

// Every window design supplies its own paper, screen and ink, so new designs need nothing here.
export function readSliceTheme(element: HTMLElement): SliceTheme {
  const style = getComputedStyle(element), canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const c = canvas.getContext('2d', { willReadFrequently: true })
  const read = (name: string, fallback: string, base: string) => {
    if (!c) return fallback
    // Translucent materials are flattened onto a plain base before sampling.
    c.fillStyle = base; c.fillRect(0, 0, 1, 1)
    c.fillStyle = fallback; c.fillStyle = style.getPropertyValue(name).trim() || fallback; c.fillRect(0, 0, 1, 1)
    return hex(Array.from(c.getImageData(0, 0, 1, 1).data.slice(0, 3)))
  }
  const ink = read('--pixel-ink', '#303a32', '#808080')
  const dark = light(ink) > 140, base = dark ? '#101412' : '#ffffff'
  const paper = read('--pixel-paper', dark ? '#252e28' : '#fbfaf5', base), screen = read('--pixel-screen', dark ? '#333f34' : '#e1e6d6', base)
  const night = dark ? mix(paper, '#000000', .4) : mix(ink, '#000000', .2)
  return {
    ink, night: mix(night, '#ffffff', .15), shadow: mix(paper, dark ? '#000000' : ink, dark ? .3 : .16),
    alone: dark ? mix(paper, ink, .28) : ink, seed: dark ? '#e8c46f' : '#7d5f22', ripe: dark ? '#ee9a86' : '#983e32',
    fields: { wind: paper, slice: mix(paper, TOMATO, dark ? .18 : .12), year: paper, hours: night, vine: screen, longest: paper, minute: TOMATO, project: screen, company: paper, packet: screen },
  }
}
