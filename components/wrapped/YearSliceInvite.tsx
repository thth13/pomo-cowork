'use client'

import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'framer-motion'
import CommunityDialog from '@/components/CommunityDialog'
import { useI18n } from '@/components/I18nProvider'
import { sliceCopy } from '@/lib/i18n/yearSlice'
import { ALONE, summarizeSlice, type YearSlice } from '@/lib/wrapped/slice'
import { createSliceScene } from '@/lib/wrapped/sliceScene'
import { readSliceTheme } from '@/lib/wrapped/sliceTheme'

// The closed timer shows no data, so one placeholder seed is enough for the scene.
const closed: YearSlice = { seeds: [{ day: 0, start: 0, minutes: 25, plan: 25, stopped: false, who: ALONE, project: -1 }], friends: [], projects: [], company: false }

export default function YearSliceInvite({ busy, onOpen, onClose }: { busy: boolean; onOpen: () => void; onClose: () => void }) {
  const { language } = useI18n()
  const copy = sliceCopy[language]
  const reduced = !!useReducedMotion()
  const stage = useRef<HTMLDivElement>(null), scenery = useRef<HTMLCanvasElement>(null), front = useRef<HTMLCanvasElement>(null), top = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const element = stage.current
    if (!element || !scenery.current || !front.current || !top.current) return
    const none = () => {}, empty = () => ''
    const scene = createSliceScene({
      stage: element, scenery: scenery.current, front: front.current, text: top.current, seeds: closed.seeds, summary: summarizeSlice(closed), reduced,
      theme: readSliceTheme(element), pixelFont: getComputedStyle(document.documentElement).getPropertyValue('--font-pixel').trim() || 'monospace',
      labels: {
        months: Array.from({ length: 12 }, (_, m) => new Date(Date.UTC(2026, m, 15)).toLocaleDateString(language, { month: 'short', timeZone: 'UTC' }).replace('.', '')),
        day: '', night: '', start: '', usual: '', project: '', minutes: empty, finished: empty, axis: empty, duration: empty, group: empty,
      },
      onOpen: none, onHover: none, onLayout: none,
    })
    if (!scene) return
    const observer = new ResizeObserver(() => scene.resize())
    observer.observe(element)
    return () => { observer.disconnect(); scene.destroy() }
  }, [language, reduced])

  // It stays until the person closes it or opens the year.
  return <CommunityDialog open title={copy.title} className="slice-call" onClose={onClose}>
    <div ref={stage} className="slice-call-art" aria-hidden="true">
      <canvas ref={scenery} className="slice-scenery" /><canvas ref={front} /><span ref={top} />
    </div>
    <div className="slice-call-text">
      <h3>{copy.ready}</h3><p>{copy.invitation}</p>
      <div className="slice-story slice-actions">
        <button type="button" disabled={busy} onClick={onOpen}>{busy ? copy.loading : copy.open}</button>
        <button type="button" className="slice-quiet" onClick={onClose}>{copy.later}</button>
      </div>
    </div>
  </CommunityDialog>
}
