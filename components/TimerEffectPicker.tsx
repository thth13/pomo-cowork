'use client'

import { useId, type CSSProperties } from 'react'
import { Ban, Check } from 'lucide-react'
import { useI18n } from '@/components/I18nProvider'
import { TimerEffects } from '@/components/TimerEffects'
import { BACKGROUNDS, TIMER_EFFECTS, type BackgroundId, type TimerEffect } from '@/lib/appearance'
import { appearanceCopy } from '@/lib/i18n/appearance'
import { useAppearanceStore } from '@/store/useAppearanceStore'
import styles from './TimerEffects.module.css'

const previewScenes = {
  rain: 'rainy-window',
  snow: 'alpine-dawn',
  autumn: 'pixel-autumn',
  sakura: 'rose-twilight',
  fireflies: 'forest-dawn',
  stars: 'aurora-lake',
} satisfies Record<Exclude<TimerEffect, 'none'>, BackgroundId>

const choices = TIMER_EFFECTS.map(effect => {
  const scene = effect !== 'none' && BACKGROUNDS.find(item => item.id === previewScenes[effect])
  const style = scene && 'preview' in scene
    ? { '--landscape': `url("${scene.preview}")` } as CSSProperties : undefined
  return { effect, style }
})

interface TimerEffectPickerProps {
  reducedMotion: boolean
  builtInEffect: TimerEffect
  showHeading?: boolean
}

export default function TimerEffectPicker({ reducedMotion, builtInEffect, showHeading = false }: TimerEffectPickerProps) {
  const { language } = useI18n()
  const copy = appearanceCopy[language]
  const name = useId()
  const selected = useAppearanceStore(state => state.timerEffect) ?? builtInEffect
  const setEffect = useAppearanceStore(state => state.setTimerEffect)

  return <fieldset className={`appearance-section ${styles.picker}`} data-no-translate>
    <legend className={showHeading ? styles.heading : 'sr-only'}>{copy.effects}</legend>
    <div className={styles.grid}>
      {choices.map(({ effect, style }) => {
        const checked = effect === selected
        return <label key={effect} className={`appearance-choice ${styles.choice}`}>
          <input type="radio" name={name} value={effect} checked={checked} onChange={() => setEffect(effect)} />
          <span className={`appearance-scene-preview ${styles.preview}`} data-effect={effect} style={style} aria-hidden="true">
            {effect === 'none' ? <Ban size={30} strokeWidth={1.6} /> : <TimerEffects effect={effect} preview />}
          </span>
          <span className="appearance-choice-label">
            {copy.effectNames[effect]}
            {checked && <Check size={14} aria-hidden="true" />}
          </span>
        </label>
      })}
    </div>
    {reducedMotion && <p className={styles.note}>{copy.effectsReducedMotion}</p>}
  </fieldset>
}
