'use client'

import { usePathname } from 'next/navigation'
import TimerScenePicker from './TimerScenePicker'
import TimerEffectPicker from './TimerEffectPicker'
import TimerStyleFace from './TimerStyleFace'
import ProBadge from '@/components/ProBadge'
import { ChristmasDecorations } from '@/components/ChristmasEffects'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, Film, Flame, Image, Layers, Leaf, Loader2, Palette, Pause, Play, RotateCcw, Sparkles, TreePine, Timer, Type, Wind, X } from 'lucide-react'
import { BACKGROUNDS, CHRISTMAS_BACKGROUND_IDS, FREE_BACKGROUNDS, getBundledBackgroundTheme, isAnimatedBackground, isChristmasWindowDesign, isPremiumBackground, isPremiumTimerFont, isPremiumTimerStyle, isPremiumWindowDesign, isSpecialWindowDesign, PLAY_BACKGROUND_EVENT, SPECIAL_WINDOW_DESIGNS, THEME_BACKGROUNDS, TIMER_FONTS, TIMER_STYLES, WINDOW_DESIGNS, wallpaperEffect, type BackgroundId, type WindowDesign } from '@/lib/appearance'
import { appearanceCopy } from '@/lib/i18n/appearance'
import { useI18n } from '@/components/I18nProvider'
import { useAppearanceStore } from '@/store/useAppearanceStore'
import { useReducedMotionPreference } from '@/hooks/useReducedMotionPreference'
import { PaywallModal } from '@/components/PaywallModal'

const standardThemes = WINDOW_DESIGNS.filter(design => !isSpecialWindowDesign(design))
const backgroundCategories = ['backgrounds', 'christmasWallpapers'] as const
const baseCategories = [...backgroundCategories, 'windowDesign', 'specialThemes', 'timerStyle', 'font', 'effects'] as const
type AppearanceCategory = (typeof baseCategories)[number] | 'workspaceStyle'
const categoryIcons = { workspaceStyle: Palette, windowDesign: Layers, specialThemes: Sparkles, backgrounds: Image, christmasWallpapers: TreePine, effects: Wind, timerStyle: Timer, font: Type }

function getBackgroundCategory(id: BackgroundId): AppearanceCategory {
  if (id === 'moonrise') return 'backgrounds'
  if (CHRISTMAS_BACKGROUND_IDS.some(christmasId => christmasId === id)) return 'christmasWallpapers'
  const design = getBundledBackgroundTheme(id)
  if (!design) return 'backgrounds'
  return isSpecialWindowDesign(design) ? 'specialThemes' : 'windowDesign'
}

const galleryBackgrounds = [
  ...FREE_BACKGROUNDS.flatMap(id => BACKGROUNDS.filter(background => background.id === id)),
  ...BACKGROUNDS.filter(background => isPremiumBackground(background.id)),
]

function AppearanceChoice({ premium, locked, name, value, checked, busy, label, className = '', onSelect, onReselect, onUnlock, children }: {
  premium: boolean
  locked: boolean
  name: string
  value: string
  checked: boolean
  busy?: boolean
  label: string
  className?: string
  onSelect: () => void
  onReselect?: () => void
  onUnlock: () => void
  children: ReactNode
}) {
  const badge = premium && <ProBadge />
  const classes = `appearance-choice ${className}`
  if (locked) return <button type="button" className={classes} data-premium aria-label={label} aria-haspopup="dialog" onClick={onUnlock}>{children}{badge}</button>
  return <label className={classes} data-premium={premium || undefined}>
    <input type="radio" name={name} value={value} checked={checked} aria-label={label} aria-busy={busy} onChange={onSelect} onClick={checked ? onReselect : undefined} />
    {children}{badge}
  </label>
}

export default function AppearanceSettings({ triggerClassName = 'timer-appearance-trigger' }: { triggerClassName?: string }) {
  const { language, t } = useI18n()
  const pathname = usePathname()
  const home = pathname === '/' || pathname === '/es'
  const appearanceCategories: readonly AppearanceCategory[] = home ? [...baseCategories, 'workspaceStyle'] : baseCategories
  const copy = appearanceCopy[language]
  const [open, setOpen] = useState(false)
  const [showPaywall, setShowPaywall] = useState(false)
  const [category, setCategory] = useState<AppearanceCategory>(appearanceCategories[0])
  const dialogRef = useRef<HTMLDialogElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const backdropPointer = useRef(false)
  const titleId = useId()
  const categoriesId = useId()
  const radioName = useId()
  const fontName = useId()
  const windowDesignName = useId()
  const specialThemeName = useId()
  const state = useAppearanceStore()
  const reducedMotion = useReducedMotionPreference()
  const selected = BACKGROUNDS.find(background => background.id === state.backgroundId) ?? BACKGROUNDS[0]
  const mediaStatus = state.pendingBackgroundId ? 'loading' : state.failedBackgroundId ? 'error' : state.mediaStatus
  const loadingBackgroundId = state.pendingBackgroundId ?? (state.mediaStatus === 'loading' ? state.backgroundId : null)
  const mediaBackgroundId = state.pendingBackgroundId ?? state.failedBackgroundId ?? selected.id
  const mediaCategory = getBackgroundCategory(mediaBackgroundId)
  const mediaTheme = getBundledBackgroundTheme(mediaBackgroundId)
  const christmasEffects = isChristmasWindowDesign(state.windowDesign) && state.timerEffect === null
  const playbackCategory = isAnimatedBackground(selected, state.timerEffect) ? getBackgroundCategory(selected.id) : null
  const openAppearance = () => {
    setCategory(appearanceCategories[0])
    setOpen(true)
  }
  const openPaywall = () => {
    // Leave the native top layer before opening the shared checkout/auth overlays.
    setOpen(false)
    setShowPaywall(true)
  }

  useEffect(() => {
    const dialog = dialogRef.current
    const trigger = triggerRef.current
    if (!open || !dialog) return
    dialog.showModal()
    return () => {
      dialog.close()
      trigger?.focus({ preventScroll: true })
    }
  }, [open])

  const panelProps = (section: AppearanceCategory) => ({
    className: 'appearance-body',
    role: 'tabpanel',
    id: `${categoriesId}-panel-${section}`,
    'aria-labelledby': `${categoriesId}-tab-${section}`,
    tabIndex: 0,
    hidden: category !== section,
  })

  const renderTheme = (design: WindowDesign) => {
    const premium = isPremiumWindowDesign(design)
    const locked = premium && !state.hasProAccess
    const checked = state.windowDesign === design
    const busy = checked && loadingBackgroundId === THEME_BACKGROUNDS[design]
    const { name, description } = copy.windowDesigns[design]

    return (
      <AppearanceChoice key={design} className="appearance-window-choice" premium={premium} locked={locked}
        name={isSpecialWindowDesign(design) ? specialThemeName : windowDesignName} value={design} checked={checked} busy={busy}
        label={`${name}. ${description}${locked ? `. ${copy.unlockPremium}` : ''}`}
        onSelect={() => state.setWindowDesign(design)}
        // Choosing Chameleon again removes the wallpaper put over it.
        onReselect={design === 'chameleon' ? () => state.setWindowDesign(design) : undefined} onUnlock={openPaywall}>
        <span className="appearance-window-preview" data-window-design={design} aria-hidden="true">
          {isChristmasWindowDesign(design) && <ChristmasDecorations parcel={design === 'christmas-parcel'} />}
          <span className="appearance-window-sample">
            <span className="appearance-window-sample-header">
              {design === 'christmas-parcel' ? '25:00' : <><i /><i /><i /></>}
            </span>
            <span className="appearance-window-sample-body"><i /><i /><i /></span>
          </span>
          {busy && <span className="appearance-scene-loading"><Loader2 size={24} /></span>}
        </span>
        <span className="appearance-choice-label">{name}{checked && <Check size={13} aria-hidden="true" />}</span>
        <span className="appearance-choice-description">{description}</span>
      </AppearanceChoice>
    )
  }

  const mediaFeedback = (
    <div className="appearance-media-feedback" role="status" aria-live="polite">
      {mediaStatus === 'loading' && <span className="sr-only">{copy.loading}</span>}
      {mediaStatus === 'error' && <><span>{state.failedBackgroundId && `${copy.names[state.failedBackgroundId]}: `}{copy.error}</span><button type="button" onClick={state.retryMedia}>{copy.retry}</button></>}
      {mediaStatus === 'blocked' && copy.blocked}
    </div>
  )

  const playbackOptions = (
    <div className="appearance-video-options">
      <p>{reducedMotion ? copy.reducedMotion : selected.kind === 'video' ? copy.silent : copy.animatedSilent}</p>
      <div>
        {!reducedMotion && (christmasEffects || state.mediaStatus !== 'error') && (
          <button type="button" className="appearance-secondary" onClick={() => {
            if (selected.kind === 'video' && state.mediaStatus !== 'error' && (state.videoPaused || state.mediaStatus === 'blocked')) {
              window.dispatchEvent(new Event(PLAY_BACKGROUND_EVENT))
            } else state.setVideoPaused(!state.videoPaused)
          }}>
            {state.videoPaused || state.mediaStatus === 'blocked' ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
            {state.videoPaused || state.mediaStatus === 'blocked' ? copy.play : copy.pause}
          </button>
        )}
        {selected.kind === 'video' && <a href={selected.source} target="_blank" rel="noopener noreferrer">{copy.source} ↗</a>}
      </div>
    </div>
  )

  return (
    <>
      <button ref={triggerRef} type="button" className={triggerClassName} onClick={openAppearance} aria-haspopup="dialog" aria-label={copy.trigger} title={copy.trigger} data-no-translate>
        <Palette size={18} aria-hidden="true" />
      </button>
      {open && (
        <dialog
          ref={dialogRef}
          className="appearance-dialog"
          aria-labelledby={titleId}
          lang={language}
          data-no-translate
          onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation() }}
          onCancel={event => { event.preventDefault(); setOpen(false) }}
          onPointerDown={event => {
            const bounds = event.currentTarget.getBoundingClientRect()
            backdropPointer.current = event.target === event.currentTarget && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom)
          }}
          onClick={event => {
            if (backdropPointer.current && event.target === event.currentTarget) setOpen(false)
            backdropPointer.current = false
          }}
        >
          <header className="appearance-header">
            <h2 id={titleId}>{copy.trigger}</h2>
            <button type="button" className="appearance-icon-button" onClick={() => setOpen(false)} aria-label={t.common.close} autoFocus><X size={20} aria-hidden="true" /></button>
          </header>
          <div className="appearance-categories" role="tablist" aria-label={copy.trigger} aria-orientation="vertical" onKeyDown={event => {
            const index = appearanceCategories.indexOf(category)
            const lastIndex = appearanceCategories.length - 1
            let nextIndex: number
            switch (event.key) {
              case 'Home': nextIndex = 0; break
              case 'End': nextIndex = lastIndex; break
              case 'ArrowUp': nextIndex = index === 0 ? lastIndex : index - 1; break
              case 'ArrowDown': nextIndex = index === lastIndex ? 0 : index + 1; break
              default: return
            }
            event.preventDefault()
            setCategory(appearanceCategories[nextIndex])
            event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]?.focus()
          }}>
            {appearanceCategories.map(section => {
              const Icon = categoryIcons[section]
              return <button key={section} type="button" role="tab" id={`${categoriesId}-tab-${section}`}
                aria-controls={`${categoriesId}-panel-${section}`} aria-selected={category === section}
                tabIndex={category === section ? 0 : -1} onClick={() => setCategory(section)}>
                <Icon size={16} aria-hidden="true" />
                <span>{copy[section]}</span>
              </button>
            })}
          </div>
          {home && <div {...panelProps('workspaceStyle')}>
            {category === 'workspaceStyle' && <TimerScenePicker onSelect={() => setOpen(false)} />}
          </div>}
          <div {...panelProps('windowDesign')}>
            <fieldset className="appearance-section">
              <legend className="sr-only">{copy.windowDesign}</legend>
              <div className="appearance-window-designs">
                {standardThemes.map(renderTheme)}
              </div>
              {(mediaCategory === 'windowDesign' || (mediaTheme && isChristmasWindowDesign(mediaTheme))) && mediaFeedback}
              {(christmasEffects || playbackCategory === 'windowDesign') && playbackOptions}
            </fieldset>
          </div>
          <div {...panelProps('specialThemes')}>
            <p className="appearance-special-description">{copy.specialThemesDescription}</p>
            <fieldset className="appearance-section">
              <legend className="sr-only">{copy.specialThemes}</legend>
              <div className="appearance-window-designs appearance-special-themes">
                {SPECIAL_WINDOW_DESIGNS.map(renderTheme)}
              </div>
              {mediaTheme && isSpecialWindowDesign(mediaTheme) && mediaFeedback}
              {playbackCategory === 'specialThemes' && playbackOptions}
            </fieldset>
          </div>
          {backgroundCategories.map(section => <div key={section} {...panelProps(section)}>
            <fieldset className="appearance-section">
              <legend className="sr-only">{copy[section]}</legend>
              <div className="appearance-scenes">
                {galleryBackgrounds.filter(background => getBackgroundCategory(background.id) === section).map(background => (
                  <AppearanceChoice key={background.id} premium={isPremiumBackground(background.id)} locked={isPremiumBackground(background.id) && !state.hasProAccess}
                    name={`${radioName}-${section}`} value={background.id} checked={(state.pendingBackgroundId ?? state.backgroundId) === background.id} busy={loadingBackgroundId === background.id}
                    label={`${copy.names[background.id]}${isPremiumBackground(background.id) && !state.hasProAccess ? `. ${copy.unlockPremium}` : ''}`}
                    onSelect={() => state.setBackground(background.id)} onUnlock={openPaywall}>
                    <span className="appearance-scene-preview">
                      {background.kind === 'default' ? <span className="appearance-garden-preview appearance-default-preview garden-page" data-background-id={background.id}><span aria-hidden="true">25:00</span></span> : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={background.preview} alt="" width={320} height={180} loading="lazy" />
                      )}
                      {background.kind === 'video' && <span className="appearance-video-badge"><Film size={12} aria-hidden="true" /><span className="sr-only">{copy.videos}</span></span>}
                      {'animation' in background && <span className="appearance-video-badge">{background.animation === 'autumn' ? <Leaf size={12} aria-hidden="true" /> : <Flame size={12} aria-hidden="true" />}<span className="sr-only">{copy.animated}</span></span>}
                      {background.kind !== 'default' && state.backgroundId === background.id && <span className="appearance-selected"><Check size={13} aria-hidden="true" /><span className="sr-only">{copy.selected}</span></span>}
                      {loadingBackgroundId === background.id && <span className="appearance-scene-loading"><Loader2 size={24} aria-hidden="true" /><span className="sr-only">{copy.loading}</span></span>}
                    </span>
                    <span className="appearance-choice-label">
                      {copy.names[background.id]}
                      {background.kind === 'default' && state.backgroundId === background.id && <span className="appearance-selected"><Check size={13} aria-hidden="true" /><span className="sr-only">{copy.selected}</span></span>}
                    </span>
                  </AppearanceChoice>
                ))}
              </div>
              {mediaCategory === section && mediaFeedback}
              {playbackCategory === section && playbackOptions}
            </fieldset>
          </div>)}
          <div {...panelProps('effects')}>
            {category === 'effects' && <TimerEffectPicker reducedMotion={reducedMotion}
              builtInEffect={christmasEffects ? 'snow' : wallpaperEffect(selected.id)} />}
          </div>
          <div {...panelProps('timerStyle')}>
            <fieldset className="appearance-section">
              <legend className="sr-only">{copy.timerStyle}</legend>
              <div className="appearance-scenes">
                {TIMER_STYLES.map(style => {
                  const premium = isPremiumTimerStyle(style)
                  const locked = premium && !state.hasProAccess
                  return (
                    <AppearanceChoice key={style} premium={premium} locked={locked}
                      name={`${radioName}-style`} value={style} checked={state.timerStyle === style}
                      label={`${copy.timerStyles[style]}${locked ? `. ${copy.unlockPremium}` : ''}`}
                      onSelect={() => state.setTimerStyle(style)} onUnlock={openPaywall}>
                      <span className="appearance-timer-preview" data-timer-font={state.timerFont} aria-hidden="true">
                        {style === 'progress-bar' ? <span className="appearance-bar-preview">18:45</span> :
                          <TimerStyleFace moving={category === 'timerStyle'} style={style} time="18:45" progress={25} label={copy.timerStyles[style]} />}
                      </span>
                      <span className="appearance-choice-label">{copy.timerStyles[style]}{state.timerStyle === style && <Check size={13} aria-hidden="true" />}</span>
                    </AppearanceChoice>
                  )
                })}
              </div>
            </fieldset>
          </div>
          <div {...panelProps('font')}>
            <fieldset className="appearance-section">
              <legend className="sr-only">{copy.font}</legend>
              <div className="appearance-fonts">
                {TIMER_FONTS.map(font => (
                  <AppearanceChoice key={font} className="appearance-font-choice" premium={isPremiumTimerFont(font)} locked={isPremiumTimerFont(font) && !state.hasProAccess}
                    name={fontName} value={font} checked={state.timerFont === font}
                    label={`${copy.fonts[font]}${isPremiumTimerFont(font) && !state.hasProAccess ? `. ${copy.unlockPremium}` : ''}`}
                    onSelect={() => state.setTimerFont(font)} onUnlock={openPaywall}>
                    <span className="appearance-font-sample" data-timer-font={font} aria-hidden="true"><span className="timer-numerals">25:00</span></span>
                    <span className="appearance-choice-label">{copy.fonts[font]}{state.timerFont === font && <Check size={13} aria-hidden="true" />}</span>
                  </AppearanceChoice>
                ))}
              </div>
            </fieldset>
          </div>
          <footer className="appearance-footer">
            <p role="status" className={state.storageAvailable ? 'sr-only' : undefined}>
              {!state.storageAvailable && copy.temporary}
            </p>
            <div>
              <button type="button" className="appearance-secondary" onClick={state.reset}><RotateCcw size={14} aria-hidden="true" />{copy.reset}</button>
              <button type="button" className="appearance-done" onClick={() => setOpen(false)}>{copy.done}</button>
            </div>
          </footer>
        </dialog>
      )}
      {showPaywall && createPortal(<PaywallModal feature="appearance" onClose={() => {
        setShowPaywall(false)
        triggerRef.current?.focus({ preventScroll: true })
      }} />, document.body)}
    </>
  )
}
