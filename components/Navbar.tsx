'use client'

import { useHomeTimerScene } from '@/hooks/useHomeTimerScene'
import { useTimerScene } from '@/store/useTimerScene'
import { currentHomeHref } from '@/lib/homeNavigation'

import { userProfileHref } from '@/lib/userProfile'
import { useCallback, useEffect, useMemo, useRef, useState, useId, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { premiumProfile, useAuthStore } from '@/store/useAuthStore'
import { hasActiveProAccess } from '@/lib/proAccess'
import { logPaywallEvent } from '@/lib/paywallEvents'
import { useHolidayRenewal } from '@/hooks/useHolidayRenewal'
import { usePaymentState } from '@/hooks/usePaymentState'
import { useHolidaySale, useHolidayPopup, markHolidaySeen } from '@/hooks/useHolidaySale'
import { GET_PRO_CLICK } from '@/lib/paywallEventTypes'
import AuthModal from './AuthModal'
import { useConnectionStore } from '@/store/useConnectionStore'
import { Check, CreditCard, Gift, Crown, User, Menu, X, CalendarCheck, CalendarClock, Timer, Users, Trophy, BarChart3, BookOpen, Settings, LogOut, ChevronRight, Sprout } from 'lucide-react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import Image from 'next/image'
import { useRoomStore } from '@/store/useRoomStore'
import { NotificationItem } from '@/types'
import { notificationsCopy } from '@/lib/i18n/notifications'
import NotificationsMenu from './NotificationsMenu'
import { openProductUpdate } from '@/lib/productUpdates'
import { groupCopy } from './groups/copy'
import PixelSprout from '@/components/PixelSprout'
import { YearRecapNavButton } from '@/components/wrapped/YearSlice'
import { habitsCopy } from '@/lib/i18n/habits'
import { gardenCopy } from '@/lib/i18n/garden'
import { statisticsCopy } from '@/lib/i18n/statistics'
import { useI18n } from '@/components/I18nProvider'
import RankAvatarFrame from '@/components/RankAvatarFrame'
import { getRankProgress } from '@/lib/ranks'
import {
  faArrowRightFromBracket,
  faArrowUpRightFromSquare,
  faChartLine,
  faClock,
  faCog,
  faUsers
} from '@fortawesome/free-solid-svg-icons'

const NOTIFICATIONS_REFRESH_MS = 5 * 60 * 1000
const HolidayOffer = dynamic(() => import('./HolidayOffer'))
const PaywallModal = dynamic(() => import('./PaywallModal').then(module => module.PaywallModal))

export default function Navbar({ compact = false, workspaceActions, navigationHint }: {
  compact?: boolean
  workspaceActions?: (closeMenu: () => void) => ReactNode
  navigationHint?: ReactNode
}) {
  const compactMenuId = useId()
  const accountPreviewId = useId()
  const [isAccountPreviewOpen, setIsAccountPreviewOpen] = useState(false)
  const compactTriggerRef = useRef<HTMLButtonElement>(null)
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false)
  const [isPaywallOpen, setIsPaywallOpen] = useState(false)
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login')
  useEffect(() => {
    if (!compact) return
    const register = () => {
      setAuthInitialMode('register')
      setIsMobileMenuOpen(false)
      setIsAuthModalOpen(true)
    }
    window.addEventListener('pomo:open-registration', register)
    return () => window.removeEventListener('pomo:open-registration', register)
  }, [compact])
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false)
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [notificationsLoading, setNotificationsLoading] = useState(false)
  const [inviteAction, setInviteAction] = useState<{ id: string; kind: 'accept' | 'decline' } | null>(null)
  const notificationsRequestRef = useRef<AbortController | null>(null)
  const notificationsFetchedAt = useRef(0)
  const autoReadRef = useRef<Set<string>>(new Set())
  const openedReadRef = useRef<Set<string>>(new Set())
  const menuRef = useRef<HTMLDivElement | null>(null)
  const mobileMenuRef = useRef<HTMLDivElement | null>(null)
  const notificationsRef = useRef<HTMLDivElement | null>(null)
  const mobileNotificationsRef = useRef<HTMLDivElement | null>(null)
  const router = useRouter()
  const auth = useAuthStore()
  const { user, isAuthenticated, logout, token } = auth
  const profile = premiumProfile(auth)
  const isPro = hasActiveProAccess(profile)
  const sale = useHolidaySale()
  const renewal = useHolidayRenewal(
    sale && isPro && !user?.paddleCancelAt ? token : null, user?.paddleSubscriptionId
  )
  const { status: paymentStatus } = usePaymentState()
  const paymentFailed = paymentStatus === 'past_due'
  const showUpgrade = !auth.isLoading && !isPro && paymentStatus === 'none' && (sale
    ? Boolean(profile)
    : compact && isAuthenticated && Boolean(user) && !user?.isAnonymous)
  const showOffer = showUpgrade || paymentFailed || Boolean(sale && isPro && renewal.offer)
  const pathname = usePathname()
  const [holidayOpen, setHolidayOpen] = useHolidayPopup(
    // An offer must not stand between a visitor and a group session that is about to start.
    sale && !pathname.startsWith('/sessions') && showOffer && !paymentFailed && !renewal.offer?.claimed && !isPaywallOpen && !isAuthModalOpen && !isMobileMenuOpen && !isNotificationsOpen && !isAccountPreviewOpen
  )
  const notificationsOwnerRef = useRef(token)
  notificationsOwnerRef.current = token
  const { setCurrentRoom } = useRoomStore()
  const { totalOnlineCount, isConnected, isChecking } = useConnectionStore()
  const { t, language } = useI18n()
  const offerLabel = paymentFailed ? t.billing.failed : renewal.offer?.claimed ? t.paywall.holiday.claimed : sale ? t.paywall.holiday.title : t.nav.upgrade
  const homeScene = useHomeTimerScene()
  const connectionStatusClass = isChecking
    ? 'bg-yellow-400'
    : isConnected
      ? 'bg-green-400'
      : 'bg-red-500'
  
  useEffect(() => {
    if (!showUpgrade && !paymentFailed) setIsPaywallOpen(false)
    if (!sale || !showOffer || paymentFailed) setHolidayOpen(false)
  }, [showUpgrade, showOffer, paymentFailed, sale, setHolidayOpen])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false)
      }
      const isInsideNotifications =
        notificationsRef.current?.contains(event.target as Node) ||
        mobileNotificationsRef.current?.contains(event.target as Node)
      if (!isInsideNotifications && !compactTriggerRef.current?.contains(event.target as Node)) {
        setIsNotificationsOpen(false)
      }
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(event.target as Node)) {
        setIsMobileMenuOpen(false)
      }
    }

    if (isMenuOpen || isMobileMenuOpen || isNotificationsOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    } else {
      document.removeEventListener('mousedown', handleClickOutside)
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isMenuOpen, isMobileMenuOpen, isNotificationsOpen])

  useEffect(() => {
    if (!isAccountPreviewOpen) return
    const dismissPreview = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsAccountPreviewOpen(false)
    }
    window.addEventListener('keydown', dismissPreview)
    return () => window.removeEventListener('keydown', dismissPreview)
  }, [isAccountPreviewOpen])

  const authHeaders = useMemo(() => {
    const t = token ?? (typeof window !== 'undefined' ? localStorage.getItem('token') : null)
    return t ? { Authorization: `Bearer ${t}` } : null
  }, [token])

  const fetchNotifications = useCallback(async (force = false) => {
    if (!authHeaders || notificationsRequestRef.current) return
    if (!force && Date.now() - notificationsFetchedAt.current < 10_000) return
    const controller = new AbortController()
    notificationsRequestRef.current = controller
    const timeout = window.setTimeout(() => controller.abort(), 20_000)
    setNotificationsLoading(true)
    try {
      const res = await fetch('/api/notifications', { headers: authHeaders, signal: controller.signal })
      if (!res.ok) return
      const data = (await res.json()) as { unreadCount: number; notifications: NotificationItem[] }
      if (controller.signal.aborted || notificationsOwnerRef.current !== token) return
      notificationsFetchedAt.current = Date.now()
      const all = Array.isArray(data.notifications) ? data.notifications : []
      const visible = all.filter((n) => n.readAt === null)
      setUnreadCount(data.unreadCount)
      setNotifications(visible)
      window.dispatchEvent(new CustomEvent('notifications-loaded', { detail: { owner: token, notifications: visible } }))
    } catch {
      // Keep the last inbox/badge; opening it or the next interval can retry.
    } finally {
      window.clearTimeout(timeout)
      if (notificationsRequestRef.current === controller) {
        notificationsRequestRef.current = null
        setNotificationsLoading(false)
      }
    }
  }, [authHeaders, token])

  useEffect(() => {
    notificationsFetchedAt.current = 0
    autoReadRef.current.clear()
    openedReadRef.current.clear()
    setUnreadCount(0)
    setNotifications([])
    setIsNotificationsOpen(false)
    if (!isAuthenticated || !authHeaders) return

    const refreshWhenVisible = () => {
      if (!document.hidden && Date.now() - notificationsFetchedAt.current >= NOTIFICATIONS_REFRESH_MS) {
        void fetchNotifications()
      }
    }
    // One initial request keeps the visible unread badge accurate.
    void fetchNotifications()
    const id = window.setInterval(refreshWhenVisible, NOTIFICATIONS_REFRESH_MS)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      notificationsRequestRef.current?.abort()
      notificationsRequestRef.current = null
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [isAuthenticated, authHeaders, fetchNotifications])

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout> | undefined
    const handleUpdate = () => {
      // Coalesce rank-up and recap updates from the same user action.
      clearTimeout(timeout)
      timeout = setTimeout(() => {
        if (notificationsRequestRef.current) { handleUpdate(); return }
        notificationsFetchedAt.current = 0
        if (!document.hidden) void fetchNotifications(true)
      }, 500)
    }
    window.addEventListener('rank-up', handleUpdate)
    window.addEventListener('notifications-updated', handleUpdate)
    return () => {
      clearTimeout(timeout)
      window.removeEventListener('rank-up', handleUpdate)
      window.removeEventListener('notifications-updated', handleUpdate)
    }
  }, [fetchNotifications])

  const markRead = useCallback(async (id: string) => {
    if (!authHeaders) return
    await fetch(`/api/notifications/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify({ read: true }),
    }).catch(() => null)
  }, [authHeaders])

  // todo: remove
  useEffect(() => {
    if (!authHeaders || notifications.length === 0) return
    const resolvedInvites = notifications.filter(
      (n) =>
        n.readAt === null &&
        n.type === 'ROOM_INVITE' &&
        n.roomInvite &&
        n.roomInvite.status !== 'PENDING'
    )
    const toMark = resolvedInvites.filter((n) => !autoReadRef.current.has(n.id))
    if (toMark.length === 0) return
    toMark.forEach((n) => autoReadRef.current.add(n.id))

    const idsToRemove = new Set(toMark.map((n) => n.id))
    void (async () => {
      await Promise.all(toMark.map((n) => markRead(n.id)))
      setNotifications((prev) => prev.filter((n) => !idsToRemove.has(n.id)))
      setUnreadCount((prev) => Math.max(0, prev - toMark.length))
    })()
  }, [notifications, authHeaders, markRead])
  // todo

  useEffect(() => {
    if (!isNotificationsOpen || notificationsLoading) return
    if (!authHeaders || notifications.length === 0) return
    markVisibleAsRead(notifications)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNotificationsOpen, notificationsLoading, notifications, authHeaders])

  const markVisibleAsRead = (items: NotificationItem[]) => {
    if (!authHeaders) return
    const toMark = items.filter(
      (n) =>
        n.readAt === null &&
        n.type !== 'PRODUCT_UPDATE' &&
        !openedReadRef.current.has(n.id) &&
        !(n.type === 'ROOM_INVITE' && n.roomInvite)
    )
    if (toMark.length === 0) return

    toMark.forEach((n) => openedReadRef.current.add(n.id))
    const readAt = new Date().toISOString()
    const idsToMark = new Set(toMark.map((n) => n.id))
    setNotifications((prev) =>
      prev.map((n) => (idsToMark.has(n.id) ? { ...n, readAt } : n))
    )
    setUnreadCount((prev) => Math.max(0, prev - toMark.length))
    void Promise.all(toMark.map((n) => markRead(n.id)))
  }

  const acceptInvite = async (notification: NotificationItem) => {
    if (!authHeaders) return
    const inviteId = notification.roomInviteId
    const roomId = notification.roomInvite?.roomId
    const roomName = notification.roomInvite?.room?.name
    if (!inviteId || !roomId || !roomName) return

    setInviteAction({ id: notification.id, kind: 'accept' })
    try {
      const res = await fetch(`/api/room-invites/${inviteId}/accept`, {
        method: 'POST',
        headers: authHeaders,
      })
      if (!res.ok) return

      await markRead(notification.id)
      await fetchNotifications(true)
      setCurrentRoom({ id: roomId, name: roomName })
      setIsNotificationsOpen(false)
      router.push(`/rooms/${roomId}`)
    } finally {
      setInviteAction(null)
    }
  }

  const declineInvite = async (notification: NotificationItem) => {
    if (!authHeaders) return
    const inviteId = notification.roomInviteId
    if (!inviteId) return

    setInviteAction({ id: notification.id, kind: 'decline' })
    try {
      const res = await fetch(`/api/room-invites/${inviteId}/decline`, {
        method: 'POST',
        headers: authHeaders,
      })
      if (!res.ok) return

      await markRead(notification.id)
      await fetchNotifications(true)
    } finally {
      setInviteAction(null)
    }
  }

  const handleLogout = () => {
    logout()
    setIsMenuOpen(false)
    setIsMobileMenuOpen(false)
    router.push(currentHomeHref())
  }

  const handleNotificationClick = async (notification: NotificationItem) => {
    if (!authHeaders) return
    if (notification.type === 'FOCUS_FRIEND') {
      setIsNotificationsOpen(false)
      setIsMenuOpen(false)
      setIsMobileMenuOpen(false)
      if (window.location.pathname === currentHomeHref()) window.dispatchEvent(new Event('pomo:open-friends'))
      else router.push(currentHomeHref() + '?friends=open')
      return
    }
    if (notification.type === 'PRODUCT_UPDATE' && notification.productUpdateId) {
      setIsNotificationsOpen(false)
      setIsMenuOpen(false)
      setIsMobileMenuOpen(false)
      compactTriggerRef.current?.focus({ preventScroll: true })
      openProductUpdate({ updateId: notification.productUpdateId, notificationId: notification.readAt ? undefined : notification.id })
      return
    }
    if (notification.type === 'MONTHLY_WRAPPED' && notification.wrappedMonth) {
      setIsNotificationsOpen(false)
      window.dispatchEvent(new CustomEvent('open-monthly-wrapped', { detail: notification.wrappedMonth }))
      return
    }
    if (notification.type !== 'WALL_MESSAGE') return

    if (!notification.readAt) {
      await markRead(notification.id)
      setUnreadCount((prev) => Math.max(0, prev - 1))
    }
    setNotifications((prev) => prev.filter((n) => n.id !== notification.id))
    setIsNotificationsOpen(false)

    const targetProfileId = notification.wallMessage?.profileUserId
    if (targetProfileId) {
      router.push(`/user/${targetProfileId}`)
    }
  }

  const handleMobileLinkClick = () => {
    setIsMobileMenuOpen(false)
  }

  const inboxProps = {
    isOpen: isNotificationsOpen,
    unreadCount, notificationsLoading, notifications, inviteAction,
    onToggle: () => {
      setIsAccountPreviewOpen(false)
      setIsMobileMenuOpen(false)
      setIsMenuOpen(false)
      if (compact && isNotificationsOpen && !unreadCount) compactTriggerRef.current?.focus({ preventScroll: true })
      setIsNotificationsOpen(!isNotificationsOpen)
      if (!isNotificationsOpen) void fetchNotifications()
    },
    onAcceptInvite: acceptInvite,
    onDeclineInvite: declineInvite,
    onNotificationClick: handleNotificationClick,
  }

  const rankProgress = getRankProgress(user?.experience)
  const accountDetails = user ? (
    <div className="workspace-account-details">
      <div className="workspace-account-name">
        <strong>{user.username}</strong>
        {isPro && (
          <span className="workspace-account-pro"><Crown size={12} aria-hidden="true" />Pro</span>
        )}
      </div>
      <p className="workspace-account-email">{user.email}</p>
      <div className="workspace-account-rank">
        <strong>{t.todayContribution.ranks[rankProgress.rank.id]}</strong>
        <span>{new Intl.NumberFormat(language).format(user.experience ?? 0)} XP</span>
      </div>
      <div className="workspace-account-progress" aria-hidden="true">
        <span style={{ width: `${rankProgress.percent}%`, background: rankProgress.rank.color }} />
      </div>
      <p className="workspace-account-next">
        {rankProgress.nextRank
          ? `${statisticsCopy[language].nextRank}: ${t.todayContribution.ranks[rankProgress.nextRank.id]} · ${new Intl.NumberFormat(language).format(rankProgress.current)} / ${new Intl.NumberFormat(language).format(rankProgress.required)} XP`
          : statisticsCopy[language].highestRank}
      </p>
    </div>
  ) : null

  return (
    <>
      <header
        ref={compact ? mobileMenuRef : undefined}
        className={compact ? 'workspace-navigation' : 'pixel-navbar bg-white dark:bg-slate-800 border-b border-gray-200 dark:border-slate-700 px-4 md:px-8 py-4'}
        onKeyDown={compact ? (event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            if (isAccountPreviewOpen) {
              setIsAccountPreviewOpen(false)
            } else if (isNotificationsOpen) {
              setIsNotificationsOpen(false)
              if (unreadCount) mobileNotificationsRef.current?.querySelector('button')?.focus()
              else compactTriggerRef.current?.focus()
            } else {
              setIsMobileMenuOpen(false)
              compactTriggerRef.current?.focus()
            }
          }
        } : undefined}
      >
        {compact && <YearRecapNavButton onOpen={() => {
          setIsMobileMenuOpen(false)
          setIsNotificationsOpen(false)
          setIsAccountPreviewOpen(false)
        }} />}
        {showOffer && (
          <button
            type="button"
            className={paymentFailed ? 'workspace-upgrade payment-failed' : sale ? 'workspace-upgrade holiday-upgrade' : 'workspace-upgrade'}
            aria-haspopup="dialog"
            aria-label={offerLabel}
            title={sale || paymentFailed ? offerLabel : t.paywall.title}
            onClick={() => {
              if (!paymentFailed) void logPaywallEvent(sale ? 'holiday_navbar_click' : GET_PRO_CLICK, renewal.offer?.plan)
              setIsMobileMenuOpen(false)
              setIsNotificationsOpen(false)
              setIsAccountPreviewOpen(false)
              if (sale && !paymentFailed) {
                markHolidaySeen()
                setHolidayOpen(true)
              } else {
                setIsPaywallOpen(true)
              }
            }}
          >
            {paymentFailed ? <CreditCard size={16} aria-hidden="true" /> : renewal.offer?.claimed ? <Check size={16} aria-hidden="true" /> : sale ? <Gift size={16} aria-hidden="true" /> : <Crown size={16} strokeWidth={2} aria-hidden="true" />}
            <span>{offerLabel}</span>
          </button>
        )}
        {compact && (
          <div className="workspace-navigation-control">
            <div
              className="workspace-account"
              onMouseEnter={() => { if (!isMobileMenuOpen && !isNotificationsOpen) setIsAccountPreviewOpen(true) }}
              onMouseLeave={() => setIsAccountPreviewOpen(false)}
              onFocus={() => { if (!isMobileMenuOpen && !isNotificationsOpen) setIsAccountPreviewOpen(true) }}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setIsAccountPreviewOpen(false)
              }}
            >
              {isAuthenticated && user ? (
                <Link prefetch={false}
                  href={userProfileHref(user)}
                  className="workspace-account-trigger"
                  data-beep-tour={user.isAnonymous ? 'register' : undefined}
                  aria-label={`${t.nav.profile}: ${user.username}`}
                  aria-describedby={isAccountPreviewOpen ? accountPreviewId : undefined}
                  onClick={() => { setIsAccountPreviewOpen(false); setIsMobileMenuOpen(false) }}
                >
                  <RankAvatarFrame experience={user.experience} thickness={2} className="h-8 w-8">
                    {user.avatarUrl ? (
                      <Image src={user.avatarUrl} alt="" width={32} height={32} className="h-full w-full object-cover" />
                    ) : (
                      <span className="workspace-account-fallback"><User size={17} aria-hidden="true" /></span>
                    )}
                  </RankAvatarFrame>
                </Link>
              ) : (
                <button type="button" data-beep-tour="register" className="workspace-account-trigger" aria-label={t.nav.login} title={t.nav.login}
                  onClick={() => { setIsMobileMenuOpen(false); setIsAuthModalOpen(true) }}>
                  <span className="workspace-account-guest"><User size={19} aria-hidden="true" /></span>
                </button>
              )}
              {isAuthenticated && user && isAccountPreviewOpen && !isMobileMenuOpen && (
                <div className="workspace-account-preview">
                  <div id={accountPreviewId} role="tooltip" className="workspace-account-card">{accountDetails}</div>
                </div>
              )}
            </div>
            <button
              ref={compactTriggerRef}
              type="button"
              className="workspace-navigation-trigger"
              aria-label={gardenCopy[language].menu}
              data-workspace-menu-trigger={compact ? '' : undefined}
              aria-expanded={isMobileMenuOpen}
              aria-controls={compactMenuId}
              onClick={() => {
                setIsMobileMenuOpen((open) => !open)
                setIsAccountPreviewOpen(false)
                setIsNotificationsOpen(false)
              }}
            >
              {isMobileMenuOpen ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}
              <span>{gardenCopy[language].menu}</span>
            </button>
            {isAuthenticated && user && (unreadCount > 0 || isNotificationsOpen) && (
              <NotificationsMenu {...inboxProps} variant="compact" containerRef={mobileNotificationsRef} />
            )}
          </div>
        )}
        {compact && !isMobileMenuOpen && !isNotificationsOpen && !isAuthModalOpen && !isPaywallOpen && !(isAuthenticated && isAccountPreviewOpen) && navigationHint}
        {!compact && <div className="flex items-center justify-between max-w-7xl mx-auto">
          <Link prefetch={false} href={language === 'es' ? '/es' : '/'} className="flex items-center space-x-2 md:space-x-3">
            <div className="w-10 h-10 bg-rose-100 dark:bg-rose-500/20 rounded-xl flex items-center justify-center">
              <PixelSprout className="w-10 h-10" />
            </div>
            <div>
              <h1 className="text-lg md:text-xl font-bold text-gray-900 dark:text-white">Pomo Cowork</h1>
            </div>
          </Link>
          
          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center space-x-2">
            <Link prefetch={false}
              href={language === 'es' ? '/es' : '/'}
              className={`px-4 py-2 rounded-lg font-medium transition-all ${
                (pathname === '/' || pathname === '/es')
                  ? 'bg-rose-600 text-white'
                  : 'hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-300'
              }`}
            >
              <FontAwesomeIcon icon={faClock} className="mr-2" />{t.nav.timer}
            </Link>
            {isAuthenticated && user && <Link prefetch={false} href="/projects" aria-current={pathname.startsWith('/projects') ? 'page' : undefined} className={`inline-flex items-center px-4 py-2 rounded-lg font-medium transition-all ${pathname.startsWith('/projects') ? 'bg-rose-600 text-white' : 'hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-300'}`}>
              <BookOpen size={16} className="mr-2" aria-hidden="true" />{language === 'es' ? 'Proyectos' : 'Projects'}
            </Link>}
            <Link prefetch={false}
              href="/rooms"
              className={`px-4 py-2 rounded-lg font-medium transition-all ${
                pathname.startsWith('/rooms') 
                  ? 'bg-rose-600 text-white'
                  : 'hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-300'
              }`}
            >
              <FontAwesomeIcon icon={faUsers} className="mr-2" />
              <span>{t.nav.rooms}</span>
            </Link>
            <Link prefetch={false}
              href="/leaderboard"
              className={`px-4 py-2 rounded-lg font-medium transition-all ${
                pathname === '/leaderboard'
                  ? 'bg-rose-600 text-white'
                  : 'hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-300'
              }`}
            >
              <FontAwesomeIcon icon={faUsers} className="mr-2" />{t.nav.leaderboard}
            </Link>
            <Link prefetch={false} href="/statistics" aria-current={pathname === '/statistics' ? 'page' : undefined} className={`inline-flex items-center px-4 py-2 rounded-lg font-medium transition-all ${pathname === '/statistics' ? 'bg-rose-600 text-white' : 'hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-300'}`}>
              <FontAwesomeIcon icon={faChartLine} className="mr-2" />{statisticsCopy[language].navigation}
            </Link>
            <Link prefetch={false} href="/habits" aria-current={pathname === '/habits' ? 'page' : undefined} className={`inline-flex items-center px-4 py-2 rounded-lg font-medium transition-all ${pathname === '/habits' ? 'bg-rose-600 text-white' : 'hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-300'}`}>
              <CalendarCheck size={16} className="mr-2" aria-hidden="true" />{habitsCopy[language].title}
            </Link>
          </nav>
          
          {/* Desktop Right Side */}
            <div className="hidden lg:flex items-center space-x-6">
            <div className="flex items-center space-x-2 text-sm text-gray-600 dark:text-slate-300">
              <div className={`w-2 h-2 rounded-full pulse-dot ${connectionStatusClass}`}></div>
              <span>{totalOnlineCount} {t.nav.online}</span>
            </div>
            
            <div className="flex items-center space-x-3">
              {isAuthenticated && user ? (
                <>
                  <NotificationsMenu {...inboxProps} variant="desktop" containerRef={notificationsRef} />

                  <div className="relative" ref={menuRef}>
                    <button
                      type="button"
                      onClick={() => setIsMenuOpen(prev => !prev)}
                      className="relative w-10 h-10 rounded-full overflow-visible text-gray-700 dark:text-slate-200 font-semibold transition-transform hover:scale-105"
                      aria-label={`${t.nav.profile}: ${user.username}`}
                      aria-haspopup="true"
                      aria-expanded={isMenuOpen}
                    >
                      <RankAvatarFrame
                        experience={user.experience}
                        thickness={3}
                        tooltip="progress"
                        tooltipAlign="right"
                        className="h-full w-full"
                      >
                        {user.avatarUrl ? (
                          <Image src={user.avatarUrl} alt={user.username} width={48} height={48} className="h-full w-full object-cover" />
                        ) : (
                          <span className="flex h-full w-full items-center justify-center bg-gray-300 dark:bg-slate-600">
                            <User className="w-4 h-4" />
                          </span>
                        )}
                      </RankAvatarFrame>
                      {isPro && (
                        <span className="absolute -top-1 -right-1 inline-flex items-center justify-center rounded-full bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-900 shadow-lg w-5 h-5">
                          <Crown className="w-3 h-3" />
                        </span>
                      )}
                    </button>

                  {isMenuOpen && (
                    <div className="absolute right-0 mt-3 w-64 rounded-2xl border border-gray-200 bg-white/95 shadow-lg ring-1 ring-black/5 backdrop-blur dark:border-slate-700 dark:bg-slate-900/95 z-50">
                      <div className="px-4 py-3 border-b border-gray-100 dark:border-slate-700">
                        <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{user.username}</p>
                        <p className="text-xs text-gray-500 dark:text-slate-400 truncate">{user.email}</p>
                      </div>
                      <div className="py-2">
                        <Link prefetch={false}
                          href={userProfileHref(user)}
                          onClick={() => setIsMenuOpen(false)}
                          className="flex items-center justify-between px-4 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <span>{t.nav.profile}</span>
                          <FontAwesomeIcon icon={faArrowUpRightFromSquare} className="text-xs" />
                        </Link>
                        <Link prefetch={false}
                          href="/settings"
                          onClick={() => setIsMenuOpen(false)}
                          className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <FontAwesomeIcon icon={faCog} className="text-xs" />
                          <span>{t.nav.settings}</span>
                        </Link>
                        <button
                          type="button"
                          onClick={handleLogout}
                          className="flex w-full items-center gap-2 px-4 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20"
                        >
                          <FontAwesomeIcon icon={faArrowRightFromBracket} className="text-xs" />
                          <span>{t.nav.logout}</span>
                        </button>
                      </div>
                    </div>
                  )}
                  </div>
                </>
              ) : (
                <button
                  onClick={() => setIsAuthModalOpen(true)}
                  className="btn-primary text-sm px-4 py-2"
                >
                  {t.nav.login}
                </button>
              )}
            </div>
          </div>

          {/* Mobile Right Side */}
          <div className="flex lg:hidden items-center space-x-3">
            <div className="flex items-center space-x-2 text-xs text-gray-600 dark:text-slate-300">
              <div className={`w-2 h-2 rounded-full pulse-dot ${connectionStatusClass}`}></div>
              <span className="hidden sm:inline">{totalOnlineCount}</span>
            </div>

            {isAuthenticated && user ? (
              <>
                <NotificationsMenu {...inboxProps} variant="mobile" containerRef={mobileNotificationsRef} />

                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen(prev => !prev)}
                  aria-label={gardenCopy[language].menu}
                  aria-expanded={isMobileMenuOpen}
                  className="relative w-9 h-9 rounded-lg bg-gray-100 dark:bg-slate-700 flex items-center justify-center text-gray-700 dark:text-slate-200 hover:bg-gray-200 dark:hover:bg-slate-600 transition-all"
                >
                  {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                </button>
              </>
            ) : (
              <button
                onClick={() => setIsAuthModalOpen(true)}
                className="btn-primary text-sm px-3 py-2"
              >
                {t.nav.login}
              </button>
            )}
          </div>
        </div>}

        {/* Shared disclosure navigation, also used by the compact homepage. */}
        {isMobileMenuOpen && (compact || (isAuthenticated && user)) && (
          <div 
            id={compact ? compactMenuId : undefined}
            ref={compact ? undefined : mobileMenuRef}
            className={compact ? "workspace-navigation-panel" : "lg:hidden mt-4 pt-4 border-t border-gray-200 dark:border-slate-700"}
          >
            {compact && workspaceActions && (
              <div className="workspace-mobile-actions">
                {workspaceActions(handleMobileLinkClick)}
              </div>
            )}
            {compact && (
              <div className="workspace-menu-heading">
                <div>
                  <p className="workspace-menu-title">{gardenCopy[language].menu}</p>
                  <span className="workspace-menu-presence"><span className={`h-1.5 w-1.5 ${connectionStatusClass}`} />{totalOnlineCount} {t.nav.online}</span>
                </div>
                {isAuthenticated && user && (
                  <Link href="/notifications" prefetch={false} className="workspace-notifications-link" onClick={handleMobileLinkClick}>
                    {notificationsCopy[language].title} <ChevronRight size={14} aria-hidden="true" />
                  </Link>
                )}
              </div>
            )}
            {/* Account details remain available to touch users in the disclosure. */}
            {compact && isAuthenticated && user && <div className="workspace-menu-touch-account">{accountDetails}</div>}
            {!compact && isAuthenticated && user && (
            <div className="px-4 py-3 mb-2 bg-gray-50 dark:bg-slate-700 rounded-xl">
              <div className="flex items-center space-x-3">
                <button type="button" aria-label={`${t.nav.profile}: ${user.username}`} onClick={() => router.push(userProfileHref(user))} className="relative w-11 h-11 rounded-full overflow-visible text-gray-700 dark:text-slate-200 font-semibold">
                  <RankAvatarFrame
                    experience={user.experience}
                    thickness={3}
                    className="h-full w-full"
                  >
                    {user.avatarUrl ? (
                      <Image src={user.avatarUrl} alt={user.username} width={44} height={44} className="h-full w-full object-cover" />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center bg-gray-300 dark:bg-slate-600">
                        <User className="w-5 h-5" />
                      </span>
                    )}
                  </RankAvatarFrame>
                  {isPro && (
                    <span className="absolute -top-1 -right-1 inline-flex items-center justify-center rounded-full bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-900 shadow-lg w-5 h-5">
                      <Crown className="w-3 h-3" />
                    </span>
                  )}
                </button>
                <div>
                  <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{user.username}</p>
                  <p className="text-xs text-gray-500 dark:text-slate-400 truncate">{user.email}</p>
                </div>
              </div>
            </div>

            )}

            <nav className="workspace-menu-links" aria-label={gardenCopy[language].menu}>
              {[
                { href: language === 'es' ? '/es' : '/', label: t.nav.timer, icon: Timer, active: (pathname === '/' || pathname === '/es') },
                ...(isAuthenticated && user ? [{ href: '/projects', label: language === 'es' ? 'Proyectos' : 'Projects', icon: BookOpen, active: pathname.startsWith('/projects') && !pathname.startsWith('/projects/public') }] : []),
                { href: '/feed', label: 'Blogs', icon: Sprout, active: pathname === '/feed' || pathname.startsWith('/projects/public') },
                { href: '/rooms', label: t.nav.rooms, icon: Users, active: pathname.startsWith('/rooms') },
                { href: '/sessions', label: groupCopy[language].title, icon: CalendarClock, active: pathname.startsWith('/sessions') },
                { href: '/leaderboard', label: t.nav.leaderboard, icon: Trophy, active: pathname === '/leaderboard' },
                { href: '/statistics', label: statisticsCopy[language].navigation, icon: BarChart3, active: pathname === '/statistics' },
                { href: '/habits', label: habitsCopy[language].title, icon: CalendarCheck, active: pathname === '/habits' },
              ].map(({ href, label, icon: Icon, active }) => (
                <Link prefetch={false} key={href} href={href} onClick={handleMobileLinkClick}
                  aria-current={active ? 'page' : undefined} className="workspace-menu-item">
                  <Icon size={16} aria-hidden="true" />
                  <span className="workspace-menu-label">{label}</span>
                  {active && <ChevronRight size={14} className="workspace-menu-current" aria-hidden="true" />}
                </Link>
              ))}
            </nav>

            {/* User Menu Items */}
            <div className="workspace-menu-settings">
              {homeScene && <button type="button" className="workspace-menu-item" onClick={() => {
                handleMobileLinkClick()
                useTimerScene.getState().select('classic')
                compactTriggerRef.current?.focus()
              }}>
                <Sprout size={16} aria-hidden="true" />
                <span className="workspace-menu-label">{language === 'es' ? 'Volver a Classic' : 'Back to Classic'}</span>
              </button>}
              {isAuthenticated && user && <Link prefetch={false}
                href={userProfileHref(user)}
                onClick={handleMobileLinkClick}
                className="workspace-menu-item"
                aria-current={pathname === userProfileHref(user) ? 'page' : undefined}
              >
                <User size={16} aria-hidden="true" />
                <span className="workspace-menu-label">{t.nav.profile}</span>
              </Link>}
              <Link prefetch={false}
                href="/settings"
                onClick={handleMobileLinkClick}
                className="workspace-menu-item"
                aria-current={pathname === '/settings' ? 'page' : undefined}
              >
                <Settings size={16} aria-hidden="true" />
                <span className="workspace-menu-label">{t.nav.settings}</span>
              </Link>

              {/* Logout */}
              {isAuthenticated && user ? <button
                type="button"
                onClick={handleLogout}
                className="workspace-menu-item workspace-menu-logout"
              >
                <LogOut size={16} aria-hidden="true" />
                <span>{t.nav.logout}</span>
              </button> : <button
                type="button"
                className="workspace-menu-item workspace-menu-login"
                onClick={() => { setIsMobileMenuOpen(false); setIsAuthModalOpen(true) }}
              >{t.nav.login}</button>}
            </div>
          </div>
        )}
      </header>

      {sale && showOffer && !paymentFailed && holidayOpen && createPortal(
        <HolidayOffer key={user?.id ?? 'guest'} renewal={isPro ? renewal.offer : null} onClaim={renewal.claim}
          onClose={() => {
            setHolidayOpen(false)
            if (isPro) renewal.refresh()
          }}
          onSelect={plan => {
            void logPaywallEvent('paywall_checkout_click', plan)
            const query = new URLSearchParams({ plan: `pro-${plan}`, from: window.location.pathname, holiday: '1' })
            setHolidayOpen(false)
            router.push(`/purchase?${query}`)
          }}
        />,
        document.body,
      )}
      {(showUpgrade || paymentFailed) && isPaywallOpen && createPortal(
        <PaywallModal trackOpen={sale} onClose={() => setIsPaywallOpen(false)} />,
        document.body,
      )}
      <AuthModal
        isOpen={isAuthModalOpen}
        initialMode={authInitialMode}
        onClose={() => { setIsAuthModalOpen(false); setAuthInitialMode('login') }}
      />
    </>
  )
}
