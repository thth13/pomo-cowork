'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Share2 } from 'lucide-react'
import dynamic from 'next/dynamic'
import { useI18n } from './I18nProvider'
import { dailyStoryCopy, type DailyStoryInput } from '@/lib/dailyStory'
import styles from './DailyStory.module.css'

const DailyStoryDialog = dynamic(() => import('./DailyStoryDialog'), { ssr: false })

export default function DailyStoryButton({ dateKey, sessions }: DailyStoryInput) {
  const { language } = useI18n()
  const [open, setOpen] = useState(false)
  const label = dailyStoryCopy[language].title

  return <>
    <button type="button" className={styles.trigger} aria-label={label} title={label}
      aria-haspopup="dialog" onClick={() => setOpen(true)} data-no-translate>
      <Share2 size={15} strokeWidth={1.7} aria-hidden="true" />
    </button>
    {open && createPortal(<DailyStoryDialog dateKey={dateKey} sessions={sessions} onClose={() => setOpen(false)} />, document.body)}
  </>
}
