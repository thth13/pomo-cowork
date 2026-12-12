'use client'

import { useId } from 'react'
import { ArrowDownLeft, ChevronRight, EyeOff, Flame, PanelBottom, Play } from 'lucide-react'
import type { TimerStatsPosition } from '@/lib/focusPreferences'
import { gardenCopy } from '@/lib/i18n/garden'
import { useI18n } from './I18nProvider'
import { useFocusPreferencesStore } from '@/store/useFocusPreferencesStore'
import styles from './TimerStatsPositionPicker.module.css'

const choices = [
  { id: 'corner', icon: ArrowDownLeft },
  { id: 'timer', icon: PanelBottom },
  { id: 'hidden', icon: EyeOff },
] as const

export default function TimerStatsPositionPicker({ value, onChange, disabled, preview = false }: {
  value: TimerStatsPosition
  onChange: (position: TimerStatsPosition) => void
  disabled?: boolean
  preview?: boolean
}) {
  const name = useId()
  const { language } = useI18n()
  const guest = useFocusPreferencesStore(state => state.hydrated && !state.accountBacked)
  const copy = gardenCopy[language].timerStats
  return <div className={styles.section} data-preview={preview} data-i18n-ignore>
    <fieldset className="tool-position-picker timer-stats-picker" disabled={disabled} aria-describedby={name}>
      <legend>{copy.title}</legend>
      <p className={styles.description} id={name}>{copy.description}</p>
      <div>
        {choices.map(({ id, icon: Icon }) => <label key={id}>
          <input type="radio" className="sr-only" name={name} checked={value === id} onChange={() => onChange(id)} />
          <span><Icon size={16} aria-hidden="true" />{copy[id]}</span>
        </label>)}
      </div>
      {guest && <p>{language === 'es' ? 'Inicia sesión para guardar esta opción.' : 'Sign in to save this preference.'}</p>}
    </fieldset>
    {preview && <div className={styles.screen} data-position={value} aria-hidden="true">
      <span className={styles.caption}>{copy.preview}</span>
      <span className={styles.digits}>25:00</span>
      {value !== 'hidden' && <span className={styles.summary}>
        {copy.today} <strong>2 h 15 min</strong>
        <span>·</span><Flame size={12} />{copy.streak}<ChevronRight size={11} />
      </span>}
      <span className={styles.start}><Play size={10} fill="currentColor" /></span>
    </div>}
  </div>
}
