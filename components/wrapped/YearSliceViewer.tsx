'use client'

import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { useReducedMotion } from 'framer-motion'
import CommunityDialog from '@/components/CommunityDialog'
import { useI18n } from '@/components/I18nProvider'
import { sliceCopy } from '@/lib/i18n/yearSlice'
import { ALONE, OTHERS, dayDate, scenesFor, summarizeSlice, type SceneId, type Seed, type Variety, type YearSlice } from '@/lib/wrapped/slice'
import { NIGHT_INK, TOMATO_INK, createSliceScene, snapper, tomato, type SliceScene, type TomatoLook } from '@/lib/wrapped/sliceScene'
import { readSliceTheme } from '@/lib/wrapped/sliceTheme'

const varieties: Record<Variety, { name: string; colors: string[]; packet: string; look?: TomatoLook; three?: boolean }> = {
  tim: { name: 'Tiny Tim', colors: ['#e8a695', '#b94e3e', '#983e32'], packet: '#f3e5de', three: true },
  krim: { name: 'Black Krim', colors: ['#a86a62', '#6e2a24', '#3f1a1c'], packet: '#e8c4b8' },
  sun: { name: 'Sungold', colors: ['#f0d999', '#dd9a3c', '#b06a28'], packet: '#c8d29b', three: true },
  brandy: { name: 'Brandywine', colors: ['#f0c0ba', '#cf6a68', '#96404a'], packet: '#f0d999' },
  marzano: { name: 'San Marzano', colors: ['#e8a695', '#b94e3e', '#983e32'], packet: '#c8d29b', look: { long: true } },
  zebra: { name: 'Green Zebra', colors: ['#dfe3a0', '#a9b75a', '#647b3b'], packet: '#e8a695', look: { zebra: true } },
}

function PacketArt({ variety }: { variety: Variety }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current, c = canvas?.getContext('2d', { willReadFrequently: true })
    if (!canvas || !c) return
    const { colors, look, three } = varieties[variety]
    const observer = new ResizeObserver(() => {
      const w = canvas.clientWidth, h = canvas.clientHeight
      if (w < 2 || h < 2) return
      canvas.width = w / 2; canvas.height = h / 2
      c.setTransform(.5, 0, 0, .5, 0, 0)
      const r = Math.min(w * .42, h * .4)
      const fruit = three ? [[.3, .6, .62], [.72, .64, .55], [.52, .4, .62]] : look?.long ? [[.33, .52, .86], [.68, .58, .8]] : [[.5, .55, 1]]
      fruit.forEach(([x, y, size]) => tomato(c, w * x, h * y, r * size, colors, look))
      snapper([...colors, '#647b5b', '#4c6346', '#f3e5de', '#303a32'])(c, canvas.width, canvas.height)
    })
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [variety])
  return <canvas ref={ref} aria-hidden="true" />
}

export default function YearSliceViewer({ slice, onClose }: { slice: YearSlice; onClose: () => void }) {
  const { language } = useI18n()
  const copy = sliceCopy[language]
  const reduced = !!useReducedMotion()
  const summary = useMemo(() => summarizeSlice(slice), [slice])
  const scenes = useMemo(() => scenesFor(summary), [summary])
  const [index, setIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [design, setDesign] = useState(0)
  const [hit, setHit] = useState<{ seed: Seed; x: number; y: number } | null>(null)
  const [packet, setPacket] = useState<CSSProperties>()
  const stage = useRef<HTMLDivElement>(null), scenery = useRef<HTMLCanvasElement>(null), front = useRef<HTMLCanvasElement>(null)
  const text = useRef<HTMLElement>(null), tip = useRef<HTMLDivElement>(null)
  const engine = useRef<SliceScene | null>(null), shown = useRef<SceneId>('wind'), press = useRef({ x: 0, y: 0 })
  const id = scenes[index]

  const go = (next: number) => {
    if (next < 0 || next >= scenes.length) return
    setFlipped(false)
    setIndex(next)
  }
  const month = (m: number, style: 'short' | 'long') => new Date(Date.UTC(2026, m, 15)).toLocaleDateString(language, { month: style, timeZone: 'UTC' }).replace('.', '')
  const day = (n: number, weekday = false) => dayDate(n).toLocaleDateString(language, { day: 'numeric', month: weekday ? 'short' : 'long', weekday: weekday ? 'short' : undefined, timeZone: 'UTC' })

  useEffect(() => {
    const element = stage.current
    if (!element || !scenery.current || !front.current || !text.current) return
    const root = getComputedStyle(document.documentElement)
    const scene = createSliceScene({
      stage: element, scenery: scenery.current, front: front.current, text: text.current, seeds: slice.seeds, summary, reduced,
      theme: readSliceTheme(element), pixelFont: root.getPropertyValue('--font-pixel').trim() || 'monospace',
      labels: {
        months: Array.from({ length: 12 }, (_, m) => month(m, 'short')), day: copy.hours.day, night: copy.hours.night,
        start: copy.minute.start, minutes: copy.plural.minute, finished: copy.minute.done,
        axis: copy.axis, usual: copy.longest.usual(copy.duration(summary.typical)), duration: copy.duration,
        project: copy.project.others,
        group: (who, name, minutes) => {
          const label = who === ALONE ? copy.company.alone : who === OTHERS || !name ? copy.company.others : name.length > 16 ? name.slice(0, 15) + '…' : name
          return `${label}, ${copy.duration(minutes)}`
        },
      },
      onOpen: () => setIndex(1), onHover: setHit,
      onLayout: ({ x, y, w, h }) => setPacket({ left: x, top: y, width: w, height: h }),
    })
    if (!scene) return
    engine.current = scene
    scene.go(shown.current, true)
    const observer = new ResizeObserver(() => scene.resize())
    observer.observe(element)
    let live = true
    document.fonts?.ready.then(() => { if (live) scene.resize() })
    return () => { live = false; observer.disconnect(); scene.destroy(); engine.current = null }
    // Labels come from the language. Month formatting is a pure helper of the same value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slice, summary, reduced, language, design])

  useEffect(() => {
    if (shown.current === id) return
    shown.current = id
    engine.current?.go(id)
  }, [id])

  // The system can switch light and dark while the window is open.
  useEffect(() => {
    const observer = new MutationObserver(() => setDesign(n => n + 1))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-window-design'] })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const box = stage.current, label = tip.current
    if (!hit || !box || !label) return
    label.style.left = Math.max(8, Math.min(hit.x - label.offsetWidth / 2, box.clientWidth - label.offsetWidth - 8)) + 'px'
    label.style.top = (hit.y > 90 ? hit.y - label.offsetHeight - 14 : hit.y + 18) + 'px'
  }, [hit])

  const point = (event: PointerEvent) => {
    const rect = stage.current!.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }
  const onControl = (event: PointerEvent) => event.target instanceof Element && !!event.target.closest('button')
  const release = (event: PointerEvent) => {
    const { x, y } = point(event), dx = x - press.current.x
    const wasWinding = id === 'wind' && stage.current!.hasPointerCapture(event.pointerId)
    engine.current?.release()
    if (wasWinding || event.type !== 'pointerup' || event.pointerType === 'mouse' || onControl(event)) return
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(y - press.current.y) * 1.5) go(index + (dx < 0 ? 1 : -1))
    else engine.current?.probe(x, y)
  }
  // Focus starts on the close button, so arrows are heard from the whole window.
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
      event.preventDefault()
      go(index + (event.key === 'ArrowRight' ? 1 : -1))
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })

  const [from, to] = summary.streak, run = to - from + 1
  const { weak } = summary, percent = Math.round(summary.finished / Math.max(1, summary.timers) * 100)
  const friend = summary.groups.find(group => group.who < OTHERS)
  const project = summary.projects[0], span = summary.projectSpan, share = (minutes: number) => Math.round(minutes / summary.total * 100)
  const sessions = copy.plural.session(summary.sessions), variety = varieties[summary.variety]
  const chapter: Record<SceneId, () => ReactNode> = {
    wind: () => <><h3><b>2026</b>{copy.wind.title}</h3><p>{copy.wind.body}</p>
      <div className="slice-actions"><button type="button" onClick={() => engine.current ? engine.current.windUp() : go(1)}>{copy.wind.action}</button></div></>,
    slice: () => <><h3><b>{summary.total < 60 ? copy.plural.minute(summary.total) : copy.plural.hour(Math.floor(summary.total / 60))}</b>{copy.slice.title}</h3>
      <p>{copy.slice.seeds(sessions, summary.sessions > 1)}</p>{summary.days > 1 && <p>{copy.slice.average(copy.duration(summary.total / summary.days), copy.plural.day(summary.days))}</p>}</>,
    year: () => <><h3><b>{month(summary.topMonth, 'long')}</b>{copy.year.title}</h3>
      <p>{copy.year.body(copy.duration(summary.months[summary.topMonth]), copy.plural.session(summary.topMonthSessions), share(summary.months[summary.topMonth]))}</p>
      <p>{copy.year.week(day(summary.topWeek * 7), copy.duration(summary.weeks[summary.topWeek]))}</p></>,
    hours: () => <><h3><b>{copy.hour(summary.hour)}</b>{copy.hours.title}</h3><p>{summary.sessions > 1 ? copy.hours.count(summary.hourCount, sessions, summary.hour) : copy.hours.single(copy.clock(summary.earliest))}</p>
      {summary.sessions > 1 && <p>{copy.hours.range(copy.clock(summary.earliest), copy.clock(summary.latest))}</p>}</>,
    vine: () => run > 1 ? <><h3><b>{copy.plural.day(run)}</b>{copy.vine.run}</h3><p>{copy.vine.streak(day(from), day(to))}</p><p>{copy.vine.total(copy.plural.day(summary.days))}</p></>
      : <><h3><b>{copy.plural.day(summary.days)}</b>{copy.vine.single}</h3><p>{copy.vine.hint}</p></>,
    longest: () => <><h3><b>{copy.duration(summary.longest.minutes)}</b>{copy.longest.title}</h3>
      <p>{summary.longestTimes > 1 ? copy.longest.tied(summary.longestTimes, day(summary.longest.day)) : copy.longest.when(day(summary.longest.day), copy.clock(summary.longest.start))}</p>
      {summary.sessions > 1 && <p>{copy.longest.typical(copy.duration(summary.typical))}</p>}</>,
    project: () => <><h3><b className="slice-name" data-long={(project?.name?.length ?? 0) > 14}>{project?.name}</b>{copy.project.title}</h3>{project && <p>{copy.project.body(copy.duration(project.minutes), share(project.minutes))}</p>}
      {span && <p>{span[0] === span[1] ? copy.project.day(day(span[0])) : copy.project.span(day(span[0]), day(span[1]))}</p>}
      {summary.total > summary.projectMinutes && <p>{copy.project.none(copy.duration(summary.total - summary.projectMinutes))}</p>}</>,
    minute: () => weak ? <><h3><b>{copy.minute.weak(weak.minute)}</b>{copy.minute.weakTitle}</h3><p>{copy.minute.pattern(percent, summary.stopped, weak.count)}</p>
      {weak.finished !== null && <p>{copy.minute.beyond(weak.beyond, weak.finished)}</p>}</>
      : <><h3><b>{copy.minute.ratio(summary.finished, summary.timers)}</b>{copy.minute.ratioTitle(summary.timers)}</h3><p>{summary.stopped ? copy.minute.few(summary.stopped) : copy.minute.all}</p></>,
    company: () => summary.company ? <><h3><b>{summary.company}%</b>{copy.company.title}</h3><p>{copy.company.body}</p>
      {friend?.name && <p>{copy.company.friend(friend.name, copy.duration(friend.minutes))}</p>}</>
      : <><h3>{copy.company.none}</h3><p>{copy.company.noneBody}</p></>,
    packet: () => <><h3>{copy.packet.title}<b>{variety.name}</b></h3><p>{copy.packet.body(sessions, summary.sessions > 1)}</p>
      <div className="slice-actions"><button type="button" onClick={() => setFlipped(!flipped)}>{flipped ? copy.packet.front : copy.packet.turn}</button>
        <button type="button" className="slice-quiet" onClick={() => go(0)}>{copy.packet.again}</button></div></>,
  }
  const notes: [string, string][] = [
    [copy.packet.harvest, copy.duration(summary.total)], [copy.packet.peak, month(summary.topMonth, 'long')], [copy.packet.longest, copy.duration(summary.longest.minutes)],
    ...(project?.name ? [[copy.packet.project, project.name] as [string, string]] : []),
    ...(summary.timers ? [[copy.packet.germination, percent + '%'] as [string, string]] : []),
    [copy.packet.best, copy.hour(summary.hour)], [copy.packet.run, copy.plural.day(run)],
    ...(summary.company !== null ? [[copy.packet.company, summary.company + '%'] as [string, string]] : []),
  ]
  const ink = id === 'hours' ? NIGHT_INK : id === 'minute' ? TOMATO_INK : undefined

  return <CommunityDialog open title={copy.title} className="slice-dialog" dismissOnBackdrop onClose={onClose}>
    <div className="slice-story">
      <div ref={stage} className="slice-stage" style={{ color: ink }}
        onPointerDown={event => {
          if (onControl(event)) return
          press.current = point(event)
          if (engine.current?.grab(press.current.x, press.current.y)) event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={event => {
          const { x, y } = point(event)
          engine.current?.pull(x)
          if (event.pointerType === 'mouse') engine.current?.probe(x, y)
          event.currentTarget.style.cursor = engine.current?.grabbable(x, y) ? 'grab' : ''
        }}
        onPointerUp={release} onPointerCancel={release} onPointerLeave={() => engine.current?.forget()}>
        <canvas ref={scenery} className="slice-scenery" aria-hidden="true" />
        <canvas ref={front} className="slice-front" aria-hidden="true" />
        <section ref={text} className="slice-text" aria-live="polite"><div key={id}>{chapter[id]()}</div></section>
        {id === 'packet' && <div className="slice-packet" style={{ ...packet, '--packet': variety.packet } as CSSProperties} onClick={() => setFlipped(!flipped)}>
          <div className="slice-card" data-flipped={flipped}>
            <div className="slice-face" aria-hidden={flipped}><small>{copy.packet.brand}</small><h4>{variety.name}</h4><PacketArt variety={summary.variety} /><small>{copy.varieties[summary.variety]}</small></div>
            <div className="slice-face slice-notes" aria-hidden={!flipped}><h4>{copy.packet.notes}</h4>
              <dl>{notes.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><small>{copy.packet.sow}</small></div>
          </div>
        </div>}
        <div ref={tip} className="slice-tip" data-on={!!hit} aria-hidden="true">{hit && <><b>{day(hit.seed.day, true)}, {copy.clock(hit.seed.start)}</b><br />
          {hit.seed.plan === null ? copy.tip.stopwatch(hit.seed.minutes) : hit.seed.stopped ? copy.tip.stopped(hit.seed.minutes, hit.seed.plan) : copy.tip.finished(hit.seed.minutes)}</>}</div>
      </div>
      <nav className="slice-nav" aria-label={copy.story}>
        <button type="button" className="slice-quiet" disabled={!index} onClick={() => go(index - 1)}>{copy.back}</button>
        <div>{scenes.map((scene, i) => <button key={scene} type="button" className="slice-dot" aria-label={copy.scenes[scene]} aria-current={i === index ? 'step' : undefined} data-past={i < index} onClick={() => go(i)}><i /></button>)}</div>
        <button type="button" onClick={() => index === scenes.length - 1 ? onClose() : go(index + 1)}>{index === scenes.length - 1 ? copy.close : copy.next}</button>
      </nav>
    </div>
  </CommunityDialog>
}
