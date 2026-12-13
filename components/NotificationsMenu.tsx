import { useId, useRef, type RefObject } from 'react'
import { Portrait } from './friends/Portrait'
import Link from 'next/link'
import { ArrowRight, Bell, CalendarDays, Check, CheckCircle2, Crown, Loader2, MessageCircle, Sparkles, Trophy, Users, X } from 'lucide-react'
import { useI18n } from '@/components/I18nProvider'
import { wrappedCopy } from '@/lib/i18n/wrapped'
import { monthLabel } from '@/lib/wrapped/analytics'
import { getProductUpdate, productUpdateCopy, PRODUCT_UPDATE_NOTIFICATION_TITLE } from '@/lib/productUpdates'
import { friendMessage, notificationsCopy } from '@/lib/i18n/notifications'
import type { NotificationItem } from '@/types'

const icons = {
  FOCUS_FRIEND: Bell, ROOM_INVITE: Users, WALL_MESSAGE: MessageCircle, RANK_UP: Trophy,
  MONTHLY_WRAPPED: CalendarDays, PREMIUM_GRANTED: Crown, PRODUCT_UPDATE: Sparkles,
}

interface NotificationsMenuProps {
  variant: 'desktop' | 'mobile' | 'compact'
  isOpen: boolean
  unreadCount: number
  notificationsLoading: boolean
  notifications: NotificationItem[]
  inviteAction: { id: string; kind: 'accept' | 'decline' } | null
  onToggle: () => void
  onAcceptInvite: (notification: NotificationItem) => void
  onDeclineInvite: (notification: NotificationItem) => void
  onNotificationClick: (notification: NotificationItem) => void
  containerRef: RefObject<HTMLDivElement>
}

export default function NotificationsMenu({
  variant, isOpen, unreadCount, notificationsLoading, notifications, inviteAction,
  onToggle, onAcceptInvite, onDeclineInvite, onNotificationClick, containerRef,
}: NotificationsMenuProps) {
  const { language, t } = useI18n()
  const copy = notificationsCopy[language]
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const compact = variant === 'compact'
  const label = unreadCount ? `${copy.title} · ${copy.unread}: ${unreadCount}` : copy.title
  const count = unreadCount > 99 ? '99+' : unreadCount
  const date = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

  return (
    <div ref={containerRef} className={`inbox inbox--${variant}`}
      onKeyDown={(event) => {
        if (!compact && isOpen && event.key === 'Escape') {
          event.stopPropagation()
          onToggle()
          trigger.current?.focus()
        }
      }}>
      <button ref={trigger} type="button" className="inbox-trigger" onClick={onToggle}
        title={isOpen ? t.common.close : label} aria-label={isOpen ? t.common.close : label}
        aria-expanded={isOpen} aria-controls={isOpen ? id : undefined}>
        {compact ? (isOpen ? <X size={17} aria-hidden /> : <span className="menu-unread-badge" aria-hidden>{count}</span>) : (
          <>
            <Bell size={18} aria-hidden />
            {unreadCount > 0 && <span className="menu-unread-badge" aria-hidden>{count}</span>}
          </>
        )}
      </button>
      {isOpen && (
        <section id={id} className="notifications-panel" aria-label={copy.title}>
          <div className="notifications-panel-header">
            <h2>{copy.title}</h2>
            {unreadCount > 0 && <span aria-label={label}>{count}</span>}
          </div>
          {!notifications.length ? (
            <div className="notifications-panel-state" role="status">
              {notificationsLoading ? <Loader2 className="animate-spin" aria-hidden /> : <CheckCircle2 aria-hidden />}
              {notificationsLoading ? copy.loading : copy.caughtUp}
            </div>
          ) : (
            <ul className="notifications-panel-list">
              {notifications.map((n) => {
                const Icon = icons[n.type] ?? Bell
                const invite = n.type === 'ROOM_INVITE' && n.roomInvite?.status === 'PENDING'
                const author = n.type === 'WALL_MESSAGE' ? n.wallMessage?.author : null
                const sender = n.focusFriend ?? n.roomInvite?.inviter ?? author
                let title = n.title
                let message = n.message
                let action: string | undefined
                if (n.type === 'FOCUS_FRIEND') {
                  message = friendMessage(message, language)
                  action = 'Focus Friends'
                } else if (n.type === 'PRODUCT_UPDATE' && n.productUpdateId) {
                  title = PRODUCT_UPDATE_NOTIFICATION_TITLE[language]
                  message = getProductUpdate(n.productUpdateId)?.summary[language] ?? message
                  action = productUpdateCopy[language].open
                } else if (n.type === 'MONTHLY_WRAPPED' && n.wrappedMonth) {
                  title = wrappedCopy[language].notification
                  message = monthLabel({ monthStart: n.wrappedMonth }, language)
                  action = copy.openRecap
                } else if (author) {
                  action = copy.openProfile
                }

                const content = (
                  <>
                    <span className="inbox-icon" aria-hidden>
                      {sender ? <Portrait person={sender} size={38} /> : <Icon size={19} />}
                    </span>
                    <span className="inbox-copy">
                      <span className="inbox-meta">
                        {copy.types[n.type]}
                        <time dateTime={n.createdAt}>{date.format(new Date(n.createdAt))}</time>
                      </span>
                      <strong>{title}</strong>
                      <span className="inbox-message">{message}</span>
                      {action && <span className="inbox-action">{action} <ArrowRight size={13} aria-hidden /></span>}
                    </span>
                  </>
                )
                return (
                  <li key={n.id} className="inbox-item" data-type={n.type}>
                    {action ? (
                      <button type="button" className="inbox-row" onClick={() => onNotificationClick(n)}>{content}</button>
                    ) : <div className="inbox-row">{content}</div>}
                    {invite && (
                      <div className="inbox-invite">
                        <button type="button" disabled={!!inviteAction} onClick={() => onAcceptInvite(n)}
                          className="notification-invite-action notification-invite-accept">
                          <Check size={14} aria-hidden />
                          {inviteAction?.id === n.id && inviteAction.kind === 'accept' ? copy.working : copy.accept}
                        </button>
                        <button type="button" disabled={!!inviteAction} onClick={() => onDeclineInvite(n)}
                          className="notification-invite-action notification-invite-decline">
                          {inviteAction?.id === n.id && inviteAction.kind === 'decline' ? copy.working : copy.decline}
                        </button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
          <Link href="/notifications" prefetch={false} onClick={onToggle} className="notifications-history-link">
            {copy.viewAll} <ArrowRight size={15} aria-hidden />
          </Link>
        </section>
      )}
    </div>
  )
}
