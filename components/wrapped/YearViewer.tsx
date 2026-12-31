'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, ArrowRight, Copy, Download, Pause, Play, RotateCcw, Share2 } from 'lucide-react'
import { useReducedMotion } from 'framer-motion'
import CommunityDialog from '@/components/CommunityDialog'
import { useI18n } from '@/components/I18nProvider'
import { wrappedCopy } from '@/lib/i18n/wrapped'
import { describeSky, yearCopy } from '@/lib/i18n/yearWrapped'
import { focusDuration } from '@/lib/wrapped/analytics'
import { downloadCard } from '@/lib/wrapped/share'
import { yearCard } from '@/lib/wrapped/yearCard'
import { chaptersFor, quizDays, type YearReport } from '@/lib/wrapped/year'
import { Flight, Medal, Orbit, SkyChart } from './YearArt'
import YearLake from './YearLake'

function YearShare({ report }: { report: YearReport }) {
  const { language } = useI18n()
  const copy = yearCopy[language], common = wrappedCopy[language]
  const [file, setFile] = useState<File | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const { text } = describeSky(report, language)
  useEffect(() => {
    let active = true
    setFailed(false)
    setFile(null)
    yearCard(report, language).then(result => { if (active) setFile(result) })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [report, language, attempt])
  const native = !!file && navigator.canShare?.({ files: [file] })
  const share = async () => {
    if (!file || busy) return
    setBusy(true)
    setStatus('')
    try { await navigator.share({ files: [file], text, title: copy.title }) }
    catch (err) { if (!(err instanceof Error && err.name === 'AbortError')) setStatus(common.error) }
    finally { setBusy(false) }
  }
  return <div className="year-share">
    <div>
      {native && <button type="button" className="year-primary" disabled={busy} onClick={share}><Share2 />{copy.share}</button>}
      {failed ? <button type="button" onClick={() => setAttempt(n => n + 1)}>{common.retry}</button>
        : <button type="button" className={native ? '' : 'year-primary'} disabled={!file || busy} title={common.download} aria-label={common.download}
          onClick={() => { if (file) { downloadCard(file); setStatus(common.downloaded) } }}><Download />{!native && common.download}</button>}
      <button type="button" title={common.copy} aria-label={common.copy} onClick={async () => {
        try { await navigator.clipboard.writeText(text); setStatus(common.copied) }
        catch { setStatus(common.error) }
      }}><Copy /></button>
    </div>
    <small role="status">{status || (failed ? common.error : copy.privacy)}</small>
  </div>
}

export default function YearViewer({ report: r, onClose }: { report: YearReport; onClose: () => void }) {
  const { language } = useI18n()
  const copy = yearCopy[language], common = wrappedCopy[language]
  const reduced = useReducedMotion()
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [direction, setDirection] = useState(1)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const stage = useRef<HTMLDivElement>(null)
  const [guess, setGuess] = useState<number | null>(null)
  const sky = describeSky(r, language)
  const quiz = quizDays(r)
  const chapters = chaptersFor(r)
  const slide = chapters[index]
  const last = chapters.length - 1
  const waitingForGuess = slide === 'quiz' && guess === null
  const go = (n: number) => {
    setPlaying(false)
    if (n === 0) setGuess(null)
    setDirection(n < index ? -1 : 1)
    setIndex(Math.max(0, Math.min(n, last)))
  }
  const advance = () => {
    if (waitingForGuess) { setGuess(-1); setPlaying(false) }
    else go(index + 1)
  }
  useEffect(() => {
    const visibility = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', visibility)
    return () => document.removeEventListener('visibilitychange', visibility)
  }, [])
  useEffect(() => {
    if (!playing || hidden || index === last) return
    const timer = setTimeout(() => {
      if (slide === 'quiz' && guess === null) {
        setGuess(-1)
        return
      }
      setDirection(1)
      setIndex(index + 1)
      if (index + 1 === last) setPlaying(false)
    }, 6200)
    return () => clearTimeout(timer)
  }, [playing, hidden, index, last, slide, guess])
  useEffect(() => {
    const dialog = stage.current?.closest('dialog')
    if (!dialog) return
    dialog.scrollTop = 0
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
      event.preventDefault()
      const step = event.key === 'ArrowRight' ? 1 : -1
      setPlaying(false)
      setDirection(step)
      setIndex(n => Math.max(0, Math.min(last, n + step)))
    }
    dialog.addEventListener('keydown', key)
    return () => dialog.removeEventListener('keydown', key)
  }, [last, index])
  const date = (iso: string, month: 'long' | 'short' = 'short') =>
    new Date(iso + 'T12:00:00Z').toLocaleDateString(language, { day: 'numeric', month, timeZone: 'UTC' })
  const weekday = (day: number, format: 'long' | 'short' = 'long') =>
    new Date(Date.UTC(2026, 0, 5 + day)).toLocaleDateString(language, { weekday: format, timeZone: 'UTC' })
  return <CommunityDialog open title={copy.title} className="year-dialog" onClose={onClose}>
    <div ref={stage} className="year-stage" data-slide={slide} style={{ '--direction': direction } as CSSProperties}
      onTouchStart={e => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }}
      onTouchCancel={() => { touch.current = null }}
      onTouchEnd={e => {
        if (!touch.current) return
        const dx = e.changedTouches[0].clientX - touch.current.x
        const dy = e.changedTouches[0].clientY - touch.current.y
        if (Math.abs(dx) > Math.max(55, Math.abs(dy) * 1.5)) go(index + (dx < 0 ? 1 : -1))
        touch.current = null
      }}>
      <YearLake sky={['cover', 'first', 'quiz', 'encore', 'return', 'milestone', 'map', 'final'].indexOf(slide)} />
      <nav aria-label={copy.title}>{chapters.map((name, i) =>
        <button type="button" key={name} aria-label={`${common.slide} ${i + 1}`} aria-current={index === i ? 'step' : undefined}
          data-past={i < index} onClick={() => go(i)}>
          {index === i && playing && !reduced && <i key={guess} style={{ animationPlayState: hidden ? 'paused' : 'running' }} />}
        </button>)}</nav>
      <div className="year-top">
        <span>POMO COWORK</span>
        {slide !== 'final' && <button type="button" aria-label={playing ? copy.pause : copy.play} title={playing ? copy.pause : copy.play}
          onClick={() => setPlaying(!playing)}>{playing ? <Pause /> : <Play />}</button>}
      </div>
      <div className="year-live" aria-live="polite" aria-atomic="true">
        <section key={slide} className="year-scene">
          {slide === 'cover' && <div className="sky-split">
            <Orbit />
            <div><p>{copy.title}</p>
              <h3>{copy.cover[0]}<br /><em>{copy.cover[1]}</em></h3>
            </div>
          </div>}
          {slide === 'first' && <>
            <p>{copy.first}</p>
            <div className="sky-ticket">
              <div>
                <h3>{date(r.first.date, 'long')}</h3>
                <dl>
                  <div><dt>{copy.start}</dt><dd>{r.first.time}</dd></div>
                  <div><dt>{copy.duration}</dt><dd>{focusDuration(r.first.minutes)}</dd></div>
                </dl>
              </div>
              <aside aria-hidden="true"><span>{copy.admit}</span><b>✦</b><span>2026</span></aside>
            </div>
          </>}
          {slide === 'quiz' && quiz && <>
            {guess === null ? <>
              <h3>{copy.quiz}</h3>
              <div className="sky-choices">{quiz.choices.map(day =>
                <button key={day} type="button" onClick={() => { setPlaying(false); setGuess(day) }}>{weekday(day)}</button>)}</div>
            </> : <>
              <p>{guess === quiz.answer ? copy.right : copy.reveal}</p>
              <h3><em>{weekday(quiz.answer)}</em></h3>
              <div className="sky-week" aria-hidden="true">{r.weekdays.map((count, i) =>
                <span key={i} data-peak={i === quiz.answer} style={{ animationDelay: `${i * .08}s` }}>
                  <small>{weekday(i, 'short')}</small><b>{count}</b>
                </span>)}</div>
              <strong>{copy.visits(r.weekdays[quiz.answer], weekday(quiz.answer))}</strong>
            </>}
          </>}
          {slide === 'encore' && <div className="sky-split">
            <Orbit fraction={r.extraMinutes / r.minutes} />
            <div><p>{copy.encore}</p>
              <h3>{focusDuration(r.extraMinutes)}</h3>
              <strong>{copy.extra}</strong><small>{copy.returns(r.repeatDays)}</small>
            </div>
          </div>}
          {slide === 'return' && r.comeback && <>
            <h3>{copy.back}</h3>
            <div className="sky-bridge"><Flight />
              <div><span>{date(r.comeback.from)}</span><em>{copy.gap(r.comeback.skipped)}</em><span>{date(r.comeback.to)}</span></div>
            </div>
            <strong>{copy.landing(focusDuration(r.comeback.minutes))}</strong>
          </>}
          {slide === 'milestone' && r.milestone && <>
            <Medal />
            <p>{copy.milestone}</p>
            <h3>{copy.crossing(r.milestone.minutes / 60)}</h3>
            <strong>{copy.crossed(r.milestone.session, date(r.milestone.date, 'long'))}</strong>
          </>}
          {slide === 'map' && <>
            <h3>{sky.stars}</h3>
            <SkyChart stars={r.stars} />
            <strong>{copy.legend}{r.stars.length >= 7 && ' ' + copy.linked}</strong>
          </>}
          {slide === 'final' && <>
            <div className="sky-split">
              <SkyChart stars={r.stars} />
              <div><p>{copy.sky}</p><h3><em>{sky.name}</em></h3>
                <strong>{sky.caption}</strong>
              </div>
            </div>
            <YearShare report={r} />
          </>}
        </section>
      </div>
      <footer>
        {index > 0 && <button type="button" aria-label={common.back} onClick={() => go(index - 1)}><ArrowLeft /></button>}
        {index > 0 && <span>{String(index + 1).padStart(2, '0')} ✦ {String(chapters.length).padStart(2, '0')}</span>}
        {slide === 'final' ? <button type="button" onClick={() => go(0)}><RotateCcw />{copy.replay}</button>
          : <button type="button" className="year-primary" onClick={advance}>{waitingForGuess ? copy.show : index ? common.nextButton : copy.open}<ArrowRight /></button>}
      </footer>
    </div>
  </CommunityDialog>
}
