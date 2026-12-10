'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Download, Share2 } from 'lucide-react'
import CommunityDialog from './CommunityDialog'
import { useI18n } from './I18nProvider'
import { dailyStoryCopy, drawDailyStory, getDailyStory, type DailyStoryInput } from '@/lib/dailyStory'
import { downloadCard } from '@/lib/wrapped/share'
import styles from './DailyStory.module.css'

export default function DailyStoryDialog({ dateKey, sessions, onClose }: DailyStoryInput & { onClose: () => void }) {
  const { language } = useI18n()
  const copy = dailyStoryCopy[language]
  const story = useMemo(() => getDailyStory({ dateKey, sessions }, language), [dateKey, sessions, language])
  const canvas = useRef<HTMLCanvasElement>(null)
  const [image, setImage] = useState<{ story: typeof story; file: File } | null>(null)
  const file = image?.story === story ? image.file : null
  const [attempt, setAttempt] = useState(0)
  const [exportFailed, setExportFailed] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [status, setStatus] = useState('')

  useEffect(() => {
    setImage(null)
    setStatus('')
    setExportFailed(false)
    const poster = canvas.current
    if (!poster) return
    let active = true
    try {
      drawDailyStory(poster, story, language)
      poster.toBlob(blob => {
        if (!active) return
        if (blob) setImage({ story, file: new File([blob], `pomo-${story.dateKey}.png`, { type: 'image/png' }) })
        else setExportFailed(true)
      }, 'image/png')
    } catch {
      setExportFailed(true)
    }
    return () => { active = false }
  }, [story, language, attempt])

  const canShare = !!file && typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })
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

  const previewLabel = [
    story.date,
    `${copy.focus}: ${story.duration}`,
    `${copy.sessions}: ${story.sessionCount}`,
    `${copy.longest}: ${story.longestMinutes} min`,
    ...story.visibleSessions.map(({ start, minutes }) => `${start}, ${minutes} min`),
    story.hiddenCount ? copy.moreSessions(story.hiddenCount) : '',
  ].filter(Boolean).join('. ')

  return <CommunityDialog open title={copy.title} className={styles.dialog} onClose={onClose} dismissOnBackdrop>
    {story.sessionCount === 0 ? <p className={styles.empty}>{copy.empty}</p> : <>
      <div className={styles.preview}>
        <canvas ref={canvas} width={1080} height={1920} role="img" aria-label={previewLabel} />
      </div>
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
    </>}
  </CommunityDialog>
}
