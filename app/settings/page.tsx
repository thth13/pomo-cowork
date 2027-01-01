'use client'

import { useState, useEffect, useRef } from 'react'
import { 
  Clock, 
  Volume2, 
  Bell, 
  Save,
  CreditCard,
  User,
  Shield,
  Bot
} from 'lucide-react'
import { useAuthStore } from '@/store/useAuthStore'
import TogglSettings from '@/components/TogglSettings'
import FocusPreferencesSettings from '@/components/FocusPreferencesSettings'
import { useTimerStore } from '@/store/useTimerStore'
import { useCompanionStore } from '@/store/useCompanionStore'
import { SHOW_MR_BEEP } from '@/lib/uiFeatures'
import { UserSettings } from '@/types'
import Navbar from '@/components/Navbar'
import PersonalNavigation from '@/components/PersonalNavigation'
import CommunityDialog from '@/components/CommunityDialog'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import './settings.css'
import AvatarUploader from '@/components/AvatarUploader'
import { useI18n } from '@/components/I18nProvider'
import AuthModal from '@/components/AuthModal'
import { PaywallModal } from '@/components/PaywallModal'
import ChangePlanDialog from '@/components/ChangePlanDialog'
import { hasLifetimeAccess } from '@/lib/proAccess'
import { usePaymentState } from '@/hooks/usePaymentState'
import { TIMER_SOUNDS } from '@/lib/timerSounds'
import { playStartSound, playEndSound, disposeNotificationSound } from '@/lib/notificationSound'

export default function SettingsPage() {
  const accountId = useAuthStore(state => state.user?.id)
  return <AccountSettings key={accountId ?? 'guest'} />
}

function AccountSettings() {
  const { t, language } = useI18n()
  const beepVisible = useCompanionStore(state => state.visible)
  const beepSyncStatus = useCompanionStore(state => state.syncStatus)
  const beepHydrated = useCompanionStore(state => state.hydrated)
  const setBeepVisible = useCompanionStore(state => state.setVisible)
  useEffect(() => {
    if (SHOW_MR_BEEP) useCompanionStore.getState().hydrate()
  }, [])
  const beepCopy = language === 'es'
    ? { title: 'Mr. Beep', label: 'Mostrar Mr. Beep', description: 'Tu compañero de concentración en pantallas de escritorio.', hint: 'Se aplica al instante y se guarda en este navegador.' }
    : { title: 'Mr. Beep', label: 'Show Mr. Beep', description: 'Your focus companion on desktop screens.', hint: 'Applies immediately and is saved in this browser.' }
  const soundCopy = language === 'es'
    ? { title: 'Señales de sonido', description: 'Sonidos al finalizar el temporizador y al iniciarse automáticamente la siguiente sesión.', background: 'También suenan con la pestaña en segundo plano.', toggle: 'Activar sonidos del temporizador', volume: 'Volumen', start: 'Sonido de inicio automático', stop: 'Sonido de finalización', preview: 'Escuchar', error: 'No se pudo reproducir el sonido. Inténtalo de nuevo.', hint: 'Los cambios se guardan automáticamente.' }
    : { title: 'Sound cues', description: 'Sounds when the timer finishes and when the next session starts automatically.', background: 'Also plays when the tab is in the background.', toggle: 'Enable timer sounds', volume: 'Volume', start: 'Auto-start sound', stop: 'Completion sound', preview: 'Preview', error: 'Could not play this sound. Try again.', hint: 'Changes are saved automatically.' }
  const profileCopy = t.settingsProfile
  const { user, isAuthenticated, isLoading: authLoading } = useAuthStore()
  const { setTimerSettings } = useTimerStore()

  interface SubscriptionDetail {
    label: string
    value: string
    helper?: string
  }
  
  const defaults: UserSettings = {
    id: '',
    userId: '',
    workDuration: 25,
    shortBreak: 5,
    longBreak: 15,
    longBreakAfter: 4,
    soundEnabled: true,
    soundVolume: 0.5,
    startSound: 'classic',
    stopSound: 'classic',
    notificationsEnabled: true,
  }
  const [draft, setDraft] = useState<Partial<UserSettings>>({})
  const settings = { ...defaults, ...user?.settings, ...draft }
  const pending = useRef<Partial<UserSettings>>({})
  const writing = useRef(false)
  const [failedFields, setFailedFields] = useState<string[]>([])

  const [profileData, setProfileData] = useState({
    username: '',
    email: '',
    description: ''
  })
  
  const [isSaving, setIsSaving] = useState(false)
  const [saveFeedback, setSaveFeedback] = useState<'saved' | { error: string } | null>(null)
  const [testMessage, setTestMessage] = useState('')
  const [soundError, setSoundError] = useState('')

  const previewSound = async (type: 'start' | 'stop') => {
    setSoundError('')
    try {
      const play = type === 'start' ? playStartSound : playEndSound
      await play(settings.soundVolume, type === 'start' ? settings.startSound : settings.stopSound)
    } catch {
      setSoundError(soundCopy.error)
    }
  }
  const [subscriptionMessage, setSubscriptionMessage] = useState('')
  const [isCancellingSubscription, setIsCancellingSubscription] = useState(false)
  const [showCancelConfirm, setShowCancelConfirm] = useState(false)
  const [showPaywall, setShowPaywall] = useState(false)
  const [showChangePlan, setShowChangePlan] = useState(false)
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false)
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null)
  const [avatarRemoved, setAvatarRemoved] = useState(false)
  const avatarReadVersion = useRef(0)

  const isProMember = Boolean(user?.isPro && (!user?.proExpiresAt || new Date(user.proExpiresAt) > new Date()))
  const isLifetime = hasLifetimeAccess(user)
  const hasScheduledCancellation = Boolean(
    user?.paddleCancelAt && new Date(user.paddleCancelAt) > new Date()
  )
  // Granted access and ended subscriptions have an end date but no next payment.
  const willNotRenew = hasScheduledCancellation || !user?.paddleSubscriptionId
  const payment = usePaymentState()
  const shouldPromptRegister = !isAuthenticated || user?.isAnonymous

  const openPaywallOrRegister = () => {
    if (shouldPromptRegister) {
      setIsAuthModalOpen(true)
      return
    }

    setShowPaywall(true)
  }
  
  const formatProExpiryDate = (dateString: string | null | undefined): string => {
    if (!dateString) return 'N/A'
    const date = new Date(dateString)
    return date.toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' })
  }

  const handleCancelSubscription = async () => {
    setSubscriptionMessage('')
    setIsCancellingSubscription(true)

    try {
      const token = localStorage.getItem('token')
      const response = await fetch('/api/paddle/cancel', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      const data = await response.json().catch(() => ({}))

      if (!response.ok) {
        setSubscriptionMessage(data.error || 'Failed to cancel subscription')
        return
      }

      useAuthStore.setState((state) => {
        if (!state.user) {
          return state
        }

        return {
          ...state,
          user: {
            ...state.user,
            paddleSubscriptionId: data.paddleSubscriptionId ?? state.user.paddleSubscriptionId ?? null,
            paddleCancelAt: data.paddleCancelAt ?? state.user.paddleCancelAt ?? null,
          },
        }
      })

      setSubscriptionMessage(
        data.paddleCancelAt
          ? `Subscription will end on ${formatProExpiryDate(data.paddleCancelAt)}.`
          : 'Subscription cancellation scheduled.'
      )
    } catch (error) {
      console.error('Failed to cancel subscription:', error)
      setSubscriptionMessage('Failed to cancel subscription')
    } finally {
      setIsCancellingSubscription(false)
    }
  }

  const subscriptionDetails: SubscriptionDetail[] = [
    {
      label: 'Plan',
      value: isProMember ? 'Pro' : 'Free',
      helper: isProMember ? 'Unlimited focus rooms and analytics.' : 'Upgrade to unlock Pro perks.',
    },
    payment.status === 'past_due'
      ? { label: t.billing.status, value: t.billing.failed, helper: t.billing.failedHelp }
      : payment.status === 'active'
        ? { label: t.billing.status, value: t.billing.settled, helper: t.billing.settledHelp }
        : {
          label: 'Status',
          value: isProMember ? 'Active' : 'Inactive',
          helper: isProMember ? 'Your subscription is currently active.' : 'No active subscription found.',
        },
    ...(isLifetime
      ? [{ label: 'Access', value: 'Lifetime', helper: 'No renewals.' }]
      : isProMember
      ? [
          {
            label: willNotRenew ? 'Access until' : 'Next payment',
            value: user?.proExpiresAt ? formatProExpiryDate(user.proExpiresAt) : '—',
            helper: user?.proExpiresAt
              ? willNotRenew
                ? 'Your Pro access remains active until this date.'
                : 'Your next Pro payment is scheduled for this date.'
              : willNotRenew
                ? 'Access end date not available.'
                : 'Next payment date not available.',
          },
        ]
      : []),
    ...(hasScheduledCancellation
      ? [
          {
            label: 'Renewal',
            value: 'Canceled',
            helper: user?.paddleCancelAt
              ? `Your subscription will stay active until ${formatProExpiryDate(user.paddleCancelAt)}.`
              : 'Your subscription will not renew.',
          },
        ]
      : []),
  ]

  const handleTestNotification = async () => {
    setTestMessage('')

    if (!settings.notificationsEnabled) {
      setTestMessage('Enable notifications toggle first')
      return
    }

    if (typeof window === 'undefined' || !('Notification' in window)) {
      setTestMessage('Browser notifications are not supported here')
      return
    }

    let permission = Notification.permission

    if (permission === 'default') {
      permission = await Notification.requestPermission()
    }

    if (permission !== 'granted') {
      setTestMessage('Allow notifications in your browser settings')
      return
    }

    try {
      new Notification('Test notification', {
        body: 'Browser notifications are working!',
        icon: '/icons/favicon-192.png',
        badge: '/icons/favicon-32.png',
      })
      setTestMessage('Notification sent')

      if (settings.soundEnabled) {
        await playEndSound(settings.soundVolume, settings.stopSound)
      }
    } catch (error) {
      console.error('Failed to send test notification:', error)
      setTestMessage('Failed to send notification')
    }

    setTimeout(() => setTestMessage(''), 5000)
  }

  useEffect(() => {
    setProfileData({
      username: user?.username || '',
      email: user?.email || '',
      description: user?.description || '',
    })
  }, [user?.id, user?.username, user?.email, user?.description])

  useEffect(() => {
    if (user?.settings) setTimerSettings(user.settings)
  }, [user?.settings, setTimerSettings])

  const handleSettingChange = async <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => {
    const token = localStorage.getItem('token')
    const owner = user?.id
    pending.current[key] = value
    setDraft(previous => ({ ...previous, [key]: value }))
    setTestMessage('')
    if (writing.current) return
    writing.current = true
    try {
      while (Object.keys(pending.current).length) {
        const changes = pending.current
        pending.current = {}
        const keys = Object.keys(changes) as (keyof UserSettings)[]
        try {
          const response = await fetch('/api/settings', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify(changes),
            keepalive: true,
          })
          if (!response.ok) throw new Error('Settings update failed')
          const updated = await response.json()
          useAuthStore.setState(state => {
            if (!state.user || state.user.id !== owner) return state
            return { user: { ...state.user, settings: { ...(state.user.settings ?? updated.settings), ...changes } } }
          })
          setFailedFields(previous => previous.filter(key => !keys.some(saved => saved === key)))
        } catch {
          setFailedFields(previous => Array.from(new Set([...previous, ...keys])))
        }
        const finished = keys.filter(key => !(key in pending.current))
        setDraft(previous => {
          const next = { ...previous }
          for (const key of finished) delete next[key]
          return next
        })
      }
    } finally {
      writing.current = false
    }
  }

  const renderSaveError = (keys: string[]) => failedFields.some(key => keys.includes(key)) && (
    <p role="alert" className="text-sm text-red-600 dark:text-red-400">
      {language === 'es' ? 'No se pudo guardar el cambio. Vuelve a intentarlo.' : 'Could not save the change. Please try again.'}
    </p>
  )

  const handleAvatarSelect = (file: File | null) => {
    const version = ++avatarReadVersion.current
    setAvatarRemoved(!file)
    setSaveFeedback(null)
    setAvatarFile(file)
    if (file) {
      const reader = new FileReader()
      reader.onloadend = () => {
        if (version === avatarReadVersion.current) setAvatarPreview(reader.result as string)
      }
      reader.readAsDataURL(file)
    } else {
      setAvatarPreview(null)
    }
  }

  const handleSave = async () => {
    setIsSaving(true)
    setSaveFeedback(null)
    
    try {
      const token = localStorage.getItem('token')
      
      // First, upload avatar if selected
      let newAvatarUrl = avatarRemoved ? undefined : user?.avatarUrl
      if (avatarFile) {
        const formData = new FormData()
        formData.append('avatar', avatarFile)

        const uploadResponse = await fetch('/api/upload/avatar', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        })

        if (uploadResponse.ok) {
          const userData = await uploadResponse.json()
          newAvatarUrl = userData.avatarUrl
        } else {
          throw new Error('Failed to upload avatar')
        }
      }

      // Save the profile independently of automatic preference updates.
      const response = await fetch('/api/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          username: profileData.username,
          email: profileData.email,
          description: profileData.description,
          removeAvatar: avatarRemoved,
        })
      })

      if (response.ok) {
        const updatedUser = await response.json()
        
        useAuthStore.setState((state) => {
          if (!state.user || state.user.id !== updatedUser.id) {
            return state
          }

          return {
            ...state,
            user: {
              ...state.user,
              username: updatedUser.username,
              email: updatedUser.email,
              description: updatedUser.description,
              avatarUrl: newAvatarUrl,
            }
          }
        })
        
        // Clear temporary avatar data
        setAvatarFile(null)
        setAvatarPreview(null)
        setAvatarRemoved(false)
        
        setSaveFeedback('saved')
      } else {
        const error = await response.json()
        setSaveFeedback({ error: error.error || 'Failed to save settings' })
      }
    } catch (error) {
      console.error('Failed to save settings:', error)
      setSaveFeedback({ error: 'Failed to save settings' })
    } finally {
      setIsSaving(false)
    }
  }

  useEffect(() => {
    return () => {
      disposeNotificationSound().catch((error) => {
        console.error('Failed to dispose audio context:', error)
      })
    }
  }, [])

  const timerControls = [
    {
      key: 'workDuration' as const,
      label: 'Work duration (minutes)',
      min: 1,
      max: 60,
      helper: 'Classic pomodoros are ~25 minutes — adjust to match your focus arc.',
    },
    {
      key: 'shortBreak' as const,
      label: 'Short break (minutes)',
      min: 1,
      max: 30,
      helper: 'Micro reset between focus sprints.',
    },
    {
      key: 'longBreak' as const,
      label: 'Long break (minutes)',
      min: 1,
      max: 60,
      helper: 'Give yourself enough time to recharge after several cycles.',
    },
    {
      key: 'longBreakAfter' as const,
      label: 'Long break after (sessions)',
      min: 2,
      max: 10,
      helper: 'Number of work sessions before you take the extended break.',
    },
  ]

  if (authLoading) {
    return (
      <div className="garden-page settings-page">
        <Navbar compact />
        <main className="settings-content personal-page-frame">
          <PersonalNavigation />
          <div className="flex min-h-64 items-center justify-center" role="status" aria-label="Loading settings">
            <div className="w-8 h-8 border-4 border-primary-200 border-t-primary-600 rounded-full animate-spin" />
          </div>
        </main>
      </div>
    )
  }

  if (!isAuthenticated) {
    return (
      <div className="garden-page settings-page">
        <Navbar compact />
        <main className="settings-content personal-page-frame">
          <PersonalNavigation />
          <FocusPreferencesSettings toolsOnly />
        </main>
      </div>
    )
  }

  return (
    <div className="garden-page settings-page">
      <Navbar compact />

      <main className="settings-content personal-page-frame">
        <PersonalNavigation />
        <div className="settings-sections">
          <section className="settings-panel settings-profile" aria-labelledby="settings-profile-title" data-i18n-ignore>
            <header className="settings-profile-header">
              <div>
                <p className="settings-profile-eyebrow">{profileCopy.account}</p>
                <h2 id="settings-profile-title" className="font-semibold">{profileCopy.title}</h2>
                <p className="settings-profile-subtitle">{profileCopy.subtitle}</p>
              </div>
              <span className="settings-profile-account"><User size={15} aria-hidden="true" />{user?.username || 'Anonymous'}</span>
            </header>
            <div className="settings-profile-layout">
              <AvatarUploader
                currentAvatar={avatarRemoved ? undefined : user?.avatarUrl}
                onFileSelect={handleAvatarSelect}
                previewUrl={avatarPreview}
                removed={avatarRemoved}
                disabled={isSaving}
                onUndoRemove={() => { setAvatarRemoved(false); setSaveFeedback(null) }}
              />
              <div className="settings-profile-fields">
                <div className="space-y-2">
                  <label htmlFor="settings-username" className="settings-profile-label">{profileCopy.username}</label>
                  <input
                    id="settings-username"
                    type="text"
                    autoComplete="username"
                    value={profileData.username}
                    onChange={(event) => {
                      setProfileData(prev => ({ ...prev, username: event.target.value }))
                      setSaveFeedback(null)
                    }}
                    className="settings-input"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="settings-email" className="settings-profile-label">{profileCopy.email}</label>
                  <input
                    id="settings-email"
                    type="email"
                    autoComplete="email"
                    value={profileData.email}
                    onChange={(event) => {
                      setProfileData(prev => ({ ...prev, email: event.target.value }))
                      setSaveFeedback(null)
                    }}
                    className="settings-input"
                  />
                </div>
                <div className="settings-profile-bio space-y-2">
                  <label htmlFor="settings-description" className="settings-profile-label">{profileCopy.bio}</label>
                  <textarea
                    id="settings-description"
                    value={profileData.description}
                    onChange={(event) => {
                      setProfileData(prev => ({ ...prev, description: event.target.value }))
                      setSaveFeedback(null)
                    }}
                    rows={3}
                    className="settings-input settings-description resize-none"
                    placeholder={profileCopy.bioPlaceholder}
                    aria-describedby="settings-profile-visibility"
                  />
                </div>
                <div id="settings-profile-visibility" className="settings-profile-visibility">
                  <Shield size={20} aria-hidden="true" />
                  <p>{profileCopy.visibility}</p>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-3">
                  <span role="status" className="text-sm">
                    {saveFeedback === 'saved' && (language === 'es' ? 'Perfil guardado.' : 'Profile saved.')}
                  </span>
                  {saveFeedback && saveFeedback !== 'saved' && (
                    <p role="alert" className="text-sm text-red-600 dark:text-red-400">{saveFeedback.error}</p>
                  )}
                  <button type="button" onClick={handleSave} disabled={isSaving} className="settings-button settings-button-primary">
                    <Save className="h-4 w-4" aria-hidden="true" />
                    {isSaving ? (language === 'es' ? 'Guardando…' : 'Saving…') : (language === 'es' ? 'Guardar perfil' : 'Save profile')}
                  </button>
                </div>
              </div>
            </div>
          </section>

          <FocusPreferencesSettings />

          <section className="settings-panel">
            <div className="relative space-y-6">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="flex items-start gap-3">
                  <span className="settings-section-icon">
                    <Clock className="h-6 w-6" />
                  </span>
                  <div>
                    <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                      Timer
                    </h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      Set your work and break durations.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid gap-6 md:grid-cols-2">
                {timerControls.map(({ key, label, min, max, helper }) => (
                  <div key={key} className="space-y-2">
                    <label htmlFor={`settings-${key}`} className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      {label}
                    </label>
                    <input
                      id={`settings-${key}`}
                      aria-describedby={`settings-${key}-help`}
                      type="number"
                      min={min}
                      max={max}
                      value={settings[key]}
                      onChange={(e) => {
                        const value = Number(e.target.value)
                        const nextValue = Number.isNaN(value)
                          ? min
                          : Math.min(max, Math.max(min, value))
                        handleSettingChange(key, nextValue)
                      }}
                      className="settings-input"
                    />
                    <p id={`settings-${key}-help`} className="text-xs text-slate-500 dark:text-slate-400">
                      {helper}
                    </p>
                  </div>
                ))}
              </div>
              {renderSaveError(timerControls.map(control => control.key))}
            </div>
          </section>

          {SHOW_MR_BEEP && <section className="settings-panel" aria-labelledby="settings-beep-title" data-i18n-ignore>
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="settings-section-icon"><Bot className="h-6 w-6" aria-hidden="true" /></span>
                <div className="space-y-2">
                  <h2 id="settings-beep-title" className="text-xl font-semibold text-slate-900 dark:text-white">{beepCopy.title}</h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400">{beepCopy.description}</p>
                  <label htmlFor="settings-beep-visible" className="text-sm font-semibold cursor-pointer">{beepCopy.label}</label>
                  <p id="settings-beep-help" className="text-xs text-slate-500 dark:text-slate-400" role="status">{beepSyncStatus === 'error'
                    ? language === 'es' ? 'Guardado en este navegador. No se pudo sincronizar con tu cuenta; se reintentará al volver a esta ventana.' : 'Saved in this browser. Account sync failed; it will retry when you return to this window.'
                    : beepSyncStatus === 'saving' || beepSyncStatus === 'loading'
                      ? language === 'es' ? 'Sincronizando…' : 'Syncing…'
                      : user && !user.isAnonymous
                        ? language === 'es' ? 'Se aplica al instante y se guarda en tu cuenta.' : 'Applies immediately and is saved to your account.'
                        : beepCopy.hint}</p>
                </div>
              </div>
              <div className="settings-toggle">
                <input id="settings-beep-visible" type="checkbox" role="switch" className="settings-checkbox settings-focus-switch" checked={beepVisible}
                  disabled={!beepHydrated} aria-describedby="settings-beep-help" onChange={event => setBeepVisible(event.currentTarget.checked)} />
              </div>
            </div>
          </section>}

          <section className="settings-panel">
            <div className="settings-alerts-layout">
              <div className="settings-inset p-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="settings-section-icon">
                        <Volume2 className="h-5 w-5" />
                      </span>
                      <div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                          {soundCopy.title}
                        </h3>
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                          {soundCopy.description}
                        </p>
                      </div>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {soundCopy.background}
                    </div>
                  </div>

                  <label className="settings-toggle">
                    <input
                      type="checkbox" role="switch"
                      checked={settings.soundEnabled}
                      onChange={(e) => handleSettingChange('soundEnabled', e.target.checked)}
                      className="settings-checkbox settings-focus-switch"
                      aria-label={soundCopy.toggle}
                    />
                  </label>
                </div>

                {renderSaveError(['soundEnabled', 'soundVolume', 'startSound', 'stopSound'])}
                {settings.soundEnabled && (
                  <div className="mt-5 space-y-2">
                    <label htmlFor="settings-volume" className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {soundCopy.volume} — {Math.round(settings.soundVolume * 100)}%
                    </label>
                    <input
                      id="settings-volume"
                      type="range"
                      min="0"
                      max="1"
                      step="0.1"
                      value={settings.soundVolume}
                      onChange={(e) => handleSettingChange('soundVolume', parseFloat(e.target.value))}
                      className="settings-volume"
                    />
                    <div className="settings-sound-choices">
                      {(['startSound', 'stopSound'] as const).map(key => {
                        const label = key === 'startSound' ? soundCopy.start : soundCopy.stop
                        return (
                          <div key={key} className="settings-sound-choice">
                            <label htmlFor={`settings-${key}`}>{label}</label>
                            <div className="settings-sound-controls">
                              <select
                                id={`settings-${key}`}
                                value={settings[key] ?? 'classic'}
                                onChange={event => { handleSettingChange(key, event.target.value); setSoundError('') }}
                              >
                                {TIMER_SOUNDS.map(sound => (
                                  <option key={sound.id} value={sound.id}>
                                    {sound[language === 'es' ? 'es' : 'en']}
                                  </option>
                                ))}
                              </select>
                              <button type="button" onClick={() => void previewSound(key === 'startSound' ? 'start' : 'stop')} aria-label={`${soundCopy.preview}: ${label}`}>
                                <Volume2 size={16} aria-hidden="true" />
                                {soundCopy.preview}
                              </button>
                            </div>
                          </div>
                        )
                      })}
                      <p className="settings-sound-hint">{soundCopy.hint}</p>
                      {soundError && <p className="settings-sound-error" role="alert">{soundError}</p>}
                    </div>
                  </div>
                )}
              </div>

              <div className="settings-inset settings-notifications">
                <div className="settings-notifications-header">
                  <span className="settings-section-icon" aria-hidden="true">
                    <Bell className="h-5 w-5" />
                  </span>
                  <div className="settings-notifications-copy">
                    <h3 id="settings-notifications-title">
                      {language === 'es' ? 'Notificaciones del navegador' : 'Browser notifications'}
                    </h3>
                    <p id="settings-notifications-description">
                      {language === 'es' ? 'Recibe un aviso cuando termine una sesión.' : 'Get an alert when a session finishes.'}
                    </p>
                  </div>
                  <label className="settings-toggle">
                    <input
                      type="checkbox" role="switch"
                      checked={settings.notificationsEnabled}
                      onChange={(e) => handleSettingChange('notificationsEnabled', e.target.checked)}
                      className="settings-checkbox settings-focus-switch"
                      aria-labelledby="settings-notifications-title"
                      aria-describedby="settings-notifications-description settings-notifications-help"
                    />
                  </label>
                </div>
                {renderSaveError(['notificationsEnabled'])}
                <div className="settings-notifications-footer">
                  <p id="settings-notifications-help">
                    {language === 'es' ? 'Requiere permiso de tu navegador.' : 'Requires permission from your browser.'}
                  </p>
                  <button
                    type="button"
                    className="settings-button settings-button-primary"
                    onClick={handleTestNotification}
                  >
                    <Bell size={15} aria-hidden="true" />
                    {language === 'es' ? 'Probar notificación' : 'Test notification'}
                  </button>
                </div>
                {testMessage && (
                  <p role="status" className="settings-notifications-status">
                    {testMessage}
                  </p>
                )}
              </div>
            </div>
          </section>

          <section id="subscription" className="settings-panel">
            <div className="relative space-y-6">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="flex items-start gap-3">
                  <span className="settings-section-icon">
                    <CreditCard className="h-6 w-6" />
                  </span>
                  <div>
                    <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                      Manage subscription
                    </h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      Review plan status and update billing details.
                    </p>
                  </div>
                </div>

                {isProMember ? (
                  <div className="flex flex-wrap items-center gap-3">
                    {!isLifetime && <button
                      type="button"
                      onClick={() => setShowChangePlan(true)}
                      className="settings-button settings-button-primary"
                    >
                      {t.changePlan.open}
                    </button>}
                    {(!isLifetime || user?.paddleSubscriptionId) && <button
                      type="button"
                      onClick={() => setShowCancelConfirm(true)}
                      disabled={isCancellingSubscription || hasScheduledCancellation}
                      className="settings-button"
                    >
                      {hasScheduledCancellation
                        ? 'Cancellation scheduled'
                        : isCancellingSubscription
                          ? 'Cancelling…'
                          : 'Cancel subscription'}
                    </button>}
                  </div>
                ) : payment.status === 'checking' ? (
                  <button type="button" disabled className="settings-button">{t.billing.checking}</button>
                ) : payment.status !== 'none' ? (
                  <button
                    type="button"
                    onClick={payment.updatePaymentMethod}
                    disabled={payment.opening}
                    className="settings-button settings-button-primary"
                  >
                    {payment.opening ? t.billing.opening : payment.status === 'active' ? t.billing.refresh : t.billing.update}
                  </button>
                ) : !isProMember ? (
                  <button
                    type="button"
                    onClick={openPaywallOrRegister}
                    className="settings-button settings-button-primary"
                  >
                    Get Pro
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="settings-button"
                    aria-disabled="true"
                  >
                    Manage subscription
                  </button>
                )}
              </div>

              {payment.failed && (
                <p role="alert" className="text-sm text-red-600 dark:text-red-400">{t.billing.openError}</p>
              )}

              {subscriptionMessage && (
                <p
                  role="status"
                  className={`text-sm ${subscriptionMessage.includes('Failed') ? 'text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'}`}
                >
                  {subscriptionMessage}
                </p>
              )}

              <div className={`grid gap-4 ${subscriptionDetails.length >= 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
                {subscriptionDetails.map(({ label, value, helper }) => (
                  <div
                    key={label}
                    className="settings-inset p-5"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {label}
                    </p>
                    <p className="mt-2 text-lg font-semibold text-slate-900 dark:text-white">
                      {value}
                    </p>
                    {helper && (
                      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                        {helper}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>


        </div>
        <footer className="settings-language" data-i18n-ignore>
          <TogglSettings />
          <LanguageSwitcher variant="settings" />
        </footer>
      </main>
      {showChangePlan && <ChangePlanDialog onClose={() => setShowChangePlan(false)} />}
      {showPaywall && <PaywallModal onClose={() => setShowPaywall(false)} />}
      <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} initialMode="register" />

      <CommunityDialog
        open={showCancelConfirm}
        title="Cancel your subscription?"
        busy={isCancellingSubscription}
        onClose={() => setShowCancelConfirm(false)}
      >
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
          Your Pro access will remain active until{' '}
          <span className="font-semibold text-slate-900 dark:text-white">
            {user?.proExpiresAt
              ? formatProExpiryDate(user.proExpiresAt)
              : 'the end of your current billing period'}
          </span>
          . After that you will be switched to the free plan. This action cannot be undone.
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => setShowCancelConfirm(false)}
            className="settings-button"
          >
            Keep Pro
          </button>
          <button
            type="button"
            disabled={isCancellingSubscription}
            onClick={async () => {
              setShowCancelConfirm(false)
              await handleCancelSubscription()
            }}
            className="settings-button settings-button-danger"
          >
            {isCancellingSubscription ? 'Cancelling…' : 'Yes, cancel subscription'}
          </button>
        </div>
      </CommunityDialog>
    </div>
  )
}
