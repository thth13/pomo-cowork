'use client'

import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Download, Share2 } from 'lucide-react'
import CommunityDialog from './CommunityDialog'
import { useI18n } from './I18nProvider'
import { useLocalStorageState } from '@/hooks/useLocalStorageState'
import { dailyStoryCopy, dailyStoryViews, describeDailyStory, getDailyStory, type DailyStoryInput, type DailyStoryView } from '@/lib/dailyStory'
import { drawDailyStory } from '@/lib/dailyStoryPoster'
import { dailyStoryStyles, drawStoryArtwork, type DailyStoryStyle } from '@/lib/dailyStoryStyles'
import { downloadCard } from '@/lib/wrapped/share'
import styles from './DailyStory.module.css'

function StyleSample({ style }: { style: DailyStoryStyle }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    ctx.setTransform(2, 0, 0, 2, 0, 0)
    ctx.fillStyle = style.base
    ctx.fillRect(0, 0, 96, 64)
    ctx.fillStyle = style.paper
    ctx.fillRect(0, 58, 96, 6)
    drawStoryArtwork(ctx, style, 6, 0, 84)
  }, [style])
  return <canvas ref={canvas} width={192} height={128} aria-hidden="true" />
}

export default function DailyStoryDialog({ dateKey, sessions, onClose }: DailyStoryInput & { onClose: () => void }) {
  const { language } = useI18n()
  const copy = dailyStoryCopy[language]
  const group = useId()
  const [storedStyle, setStyle] = useLocalStorageState<DailyStoryStyle['id']>('pomo.dailyStory.style', 'print')
  const [storedView, setView] = useLocalStorageState<DailyStoryView>('pomo.dailyStory.view', 'timeline')
  const style = dailyStoryStyles.find(option => option.id === storedStyle) ?? dailyStoryStyles[0]
  const view = dailyStoryViews.find(option => option === storedView) ?? dailyStoryViews[0]
  const story = useMemo(() => getDailyStory({ dateKey, sessions }, language, view), [dateKey, sessions, language, view])
  const canvas = useRef<HTMLCanvasElement>(null)
  const [image, setImage] = useState<{ story: typeof story; style: DailyStoryStyle; file: File } | null>(null)
  const file = image?.story === story && image.style === style ? image.file : null
  const [attempt, setAttempt] = useState(0)
  const [exportFailed, setExportFailed] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [status, setStatus] = useState('')

  useLayoutEffect(() => {
    setImage(null)
    setStatus('')
    setExportFailed(false)
    const poster = canvas.current
    if (!poster) return
    let active = true
    try {
      drawDailyStory(poster, story, style, language)
      poster.toBlob(blob => {
        if (!active) return
        if (blob) setImage({ story, style, file: new File([blob], `pomo-${story.dateKey}-${style.id}-${view}.png`, { type: 'image/png' }) })
        else setExportFailed(true)
      }, 'image/png')
    } catch {
      setExportFailed(true)
    }
    return () => { active = false }
  }, [story, style, language, view, attempt])

  const canShare = typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && (!file || navigator.canShare({ files: [file] }))
  const canCopy = typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function'
  async function share() {
    if (!file || sharing) return
    setSharing(true)
    setStatus('')
    try {
      if (canShare) {
        await navigator.share({ files: [file], title: copy.headline })
      } else {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': file })])
        setStatus(copy.copied)
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) setStatus(canShare ? copy.shareError : copy.copyError)
    } finally {
      setSharing(false)
    }
  }

  function save() {
    if (!file) return
    try {
      downloadCard(file)
      setStatus(copy.saved)
    } catch {
      setStatus(copy.downloadError)
    }
  }

  const previewLabel = `${style.name[language]} · ${copy.views[view]}. ${describeDailyStory(story)}`
  const dialogClass = story.sessionCount ? `${styles.dialog} ${styles.editorDialog}` : styles.dialog
  return <CommunityDialog open title={copy.title} className={dialogClass} onClose={onClose} dismissOnBackdrop>
    {story.sessionCount === 0 ? <p className={styles.empty}>{copy.empty}</p> : <div className={styles.editor}>
      <div className={styles.preview}>
        <canvas ref={canvas} width={1080} height={1920} role="img" aria-label={previewLabel} />
      </div>
      <div className={styles.settings}>
        <fieldset className={styles.styleField} disabled={sharing}>
          <legend>{copy.style}</legend>
          <div className={styles.styleGrid}>
            {dailyStoryStyles.map(option => <label key={option.id} className={styles.styleChoice}>
              <input className="sr-only" type="radio" name={group} value={option.id}
                checked={style.id === option.id} onChange={() => setStyle(option.id)} />
              <span className={styles.sample}>
                <StyleSample style={option} />
                {style.id === option.id && <span className={styles.check}><Check size={11} strokeWidth={3} aria-hidden="true" /></span>}
              </span>
              <span>{option.name[language]}</span>
            </label>)}
          </div>
        </fieldset>
        <label className={styles.contentField}>
          <span>{copy.content}</span>
          <select value={view} disabled={sharing} onChange={event => setView(event.currentTarget.value as DailyStoryView)}>
            {dailyStoryViews.map(option => <option key={option} value={option}>{copy.views[option]}</option>)}
          </select>
        </label>
        <div className={styles.export}>
          <div className={styles.actions}>
            {(canShare || canCopy) && <button type="button" className={styles.primary} disabled={!file || sharing} onClick={share}>
              {canShare ? <Share2 size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              {canShare ? copy.share : copy.copyImage}
            </button>}
            <button type="button" className={canShare || canCopy ? styles.secondary : styles.primary} disabled={!file || sharing} onClick={save}>
              <Download size={16} aria-hidden="true" />{copy.save}
            </button>
          </div>
          {exportFailed && <p role="alert" className={styles.feedback}>{copy.exportError}{' '}
            <button type="button" onClick={() => setAttempt(value => value + 1)}>{copy.retry}</button>
          </p>}
          <p role="status" className={styles.feedback}>{status}</p>
        </div>
      </div>
    </div>}
  </CommunityDialog>
}
