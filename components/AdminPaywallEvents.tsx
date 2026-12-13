'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useAuthStore } from '@/store/useAuthStore'
import { useI18n } from '@/components/I18nProvider'
import { userProfileHref } from '@/lib/userProfile'
import { GET_PRO_CLICK, type PaywallEventName } from '@/lib/paywallEventTypes'
import CommunityDialog from '@/components/CommunityDialog'

interface PaywallEventEntry {
  id: string
  event: PaywallEventName
  plan: 'monthly' | 'yearly' | null
  pagePath: string
  isAuthenticated: boolean
  userId: string | null
  createdAt: string
  user: { id: string; username: string; email: string; isAnonymous: boolean } | null
}

interface EventPage {
  getPro: { clicks: number; uniqueVisitors: number; unidentified: number }
  events: PaywallEventEntry[]
  page: number
  pageSize: number
  total: number
}

const buttonClass = 'community-button cursor-pointer focus-visible:outline focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50'

export default function AdminPaywallEvents() {
  const token = useAuthStore(state => state.token)
  const { language, t } = useI18n()
  const es = language === 'es'
  const eventLabels: Record<PaywallEventEntry['event'], string> = {
    [GET_PRO_CLICK]: es ? `Clic en ${t.nav.upgrade} (barra superior)` : `Clicked ${t.nav.upgrade} (top bar)`,
    paywall_open: es ? 'Abrió la ventana' : 'Opened modal',
    paywall_checkout_click: es ? 'Clic en continuar al pago' : 'Clicked Continue to checkout',
    support_pomo_click: es ? 'Clic en Support Pomo Cowork' : 'Clicked Support Pomo Cowork',
  }
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const clicksOnly = searchParams.get('paywallEvent') === GET_PRO_CLICK
  const rawPage = Number(searchParams.get('paywallPage') ?? 1)
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1
  const [data, setData] = useState<EventPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<'auth' | 'forbidden' | 'load' | null>(null)
  const [revision, setRevision] = useState(0)
  const [selectedEntry, setSelectedEntry] = useState<PaywallEventEntry | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleted, setDeleted] = useState(false)
  const deleteController = useRef<AbortController | null>(null)
  const refreshButton = useRef<HTMLButtonElement>(null)
  const focusAfterDelete = useRef(false)

  useEffect(() => {
    setSelectedEntry(null)
    setDeleteError(null)
    setDeleted(false)
    setDeleting(false)
    return () => {
      deleteController.current?.abort()
      deleteController.current = null
    }
  }, [token])

  useEffect(() => {
    if (!loading && focusAfterDelete.current) {
      focusAfterDelete.current = false
      refreshButton.current?.focus({ preventScroll: true })
    }
  }, [loading])

  async function deleteEntry() {
    if (!selectedEntry || deleteController.current) return
    const controller = new AbortController()
    deleteController.current = controller
    const timeout = window.setTimeout(() => controller.abort(), 15000)
    setDeleting(true)
    setDeleteError(null)
    try {
      const authToken = token ?? localStorage.getItem('token')
      if (!authToken) {
        setDeleteError(es ? 'Inicia sesión de nuevo para eliminar eventos.' : 'Sign in again to delete events.')
        return
      }
      const response = await fetch(`/api/admin/paywall-events?id=${encodeURIComponent(selectedEntry.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
        signal: controller.signal,
      })
      if (deleteController.current !== controller) return
      if (!response.ok) {
        setDeleteError(response.status === 401
          ? (es ? 'Inicia sesión de nuevo para eliminar eventos.' : 'Sign in again to delete events.')
          : response.status === 403
            ? (es ? 'Solo los administradores pueden eliminar eventos.' : 'Only administrators can delete events.')
            : (es ? 'No se pudo eliminar el evento. Vuelve a intentarlo.' : 'Could not delete event. Try again.'))
        return
      }
      setSelectedEntry(null)
      setDeleted(true)
      focusAfterDelete.current = true
      setRevision(value => value + 1)
    } catch {
      if (deleteController.current === controller) {
        setDeleteError(es ? 'No se pudo confirmar la eliminación. Vuelve a intentarlo.' : 'Could not confirm deletion. Try again.')
      }
    } finally {
      window.clearTimeout(timeout)
      if (deleteController.current === controller) {
        deleteController.current = null
        setDeleting(false)
      }
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 15000)
    let active = true
    setLoading(true)
    setError(null)
    setData(null)

    async function load() {
      try {
        const authToken = token ?? localStorage.getItem('token')
        if (!authToken) {
          setError('auth')
          return
        }
        const params = new URLSearchParams({ page: String(page) })
        if (clicksOnly) params.set('event', GET_PRO_CLICK)
        const response = await fetch(`/api/admin/paywall-events?${params}`, {
          headers: { Authorization: `Bearer ${authToken}` },
          cache: 'no-store',
          signal: controller.signal,
        })
        if (!active) return
        if (!response.ok) {
          setError(response.status === 401 ? 'auth' : response.status === 403 ? 'forbidden' : 'load')
          return
        }
        const result = await response.json() as EventPage
        if (active) setData(result)
      } catch {
        if (active) setError('load')
      } finally {
        window.clearTimeout(timeout)
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [token, page, clicksOnly, revision])

  function goToPage(nextPage: number, onlyGetPro = clicksOnly) {
    const params = new URLSearchParams(searchParams.toString())
    if (onlyGetPro) params.set('paywallEvent', GET_PRO_CLICK)
    else params.delete('paywallEvent')
    params.set('paywallPage', String(nextPage))
    router.replace(`${pathname}?${params}#events`, { scroll: false })
  }

  const errorMessage = error === 'auth'
    ? (es ? 'Inicia sesión de nuevo para ver los eventos.' : 'Sign in again to view events.')
    : error === 'forbidden'
      ? (es ? 'Solo los administradores pueden ver estos eventos.' : 'Only administrators can view these events.')
      : (es ? 'No se pudieron cargar los eventos. Vuelve a intentarlo.' : 'Could not load events. Try again.')

  return (
    <section className="space-y-4" aria-labelledby="paywall-events-title" data-no-translate>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="paywall-events-title" className="text-lg font-semibold text-[var(--admin-ink)]">
            {es ? 'Actividad de Upgrade to Pro y Support Pomo' : 'Upgrade to Pro and Support Pomo activity'}
          </h2>
          <p className="text-xs text-[var(--admin-muted)]">
            {es ? `Los clics en ${t.nav.upgrade} y las aperturas de la ventana se registran por separado.` : `${t.nav.upgrade} clicks and modal opens are recorded separately.`}
          </p>
        </div>
        <button ref={refreshButton} type="button" className={buttonClass} disabled={loading || deleting} onClick={() => setRevision(value => value + 1)}>
          {es ? 'Actualizar' : 'Refresh'}
        </button>
      </div>

      <div className="rounded-xl border border-[var(--admin-line)] bg-[var(--admin-surface)] p-4">
        <h3 className="text-sm font-semibold">{t.nav.upgrade} · {es ? 'Barra superior · Todo el historial' : 'Top bar · All time'}</h3>
        <dl className="my-3 flex flex-wrap gap-x-10 gap-y-2" aria-busy={loading}>
          <div>
            <dt className="text-xs text-[var(--admin-muted)]">{es ? 'Visitantes únicos' : 'Unique visitors'}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{data?.getPro.uniqueVisitors.toLocaleString(language) ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--admin-muted)]">{es ? 'Clics totales' : 'Total clicks'}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{data?.getPro.clicks.toLocaleString(language) ?? '—'}</dd>
          </div>
        </dl>
        <p className="text-xs text-[var(--admin-muted)]">
          {es ? 'Se cuenta una vez cada cuenta o navegador invitado. Los clics sin identificador solo se suman al total.' : 'Each account or guest browser counts once. Clicks without an ID only count toward total clicks.'}
          {!!data?.getPro.unidentified && ` ${es ? 'Sin identificador' : 'Without ID'} · ${data.getPro.unidentified}`}
        </p>
      </div>
      <div className="admin-data-filters flex-wrap" role="group" aria-label={es ? 'Filtrar eventos' : 'Filter events'}>
        <button type="button" aria-pressed={!clicksOnly} disabled={deleting} onClick={() => goToPage(1, false)}>{es ? 'Todos los eventos' : 'All events'}</button>
        <button type="button" aria-pressed={clicksOnly} disabled={deleting} onClick={() => goToPage(1, true)}>{es ? `Clics en ${t.nav.upgrade}` : `${t.nav.upgrade} clicks`}</button>
      </div>
      <div role="status" className="text-sm text-[var(--admin-secondary)]">
        {deleted && (es ? 'Evento eliminado.' : 'Event deleted.')}
      </div>

      <div className="min-h-[16rem] rounded-xl border border-[var(--admin-line)] bg-[var(--admin-surface)]" aria-busy={loading}>
        {loading && <p className="p-6 text-sm" role="status">{es ? 'Cargando eventos…' : 'Loading events…'}</p>}
        {error && <p className="p-6 text-sm text-red-600" role="alert">{errorMessage}</p>}
        {!loading && !error && data?.events.length === 0 && (
          <p className="p-6 text-sm text-[var(--admin-muted)]">{clicksOnly
            ? (es ? `Aún no hay clics en ${t.nav.upgrade}.` : `No ${t.nav.upgrade} clicks yet.`)
            : (es ? 'Aún no hay eventos.' : 'No events yet.')}</p>
        )}
        {!loading && !error && !!data?.events.length && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{es ? 'Actividad de Upgrade to Pro y Support Pomo' : 'Upgrade to Pro and Support Pomo activity'}</caption>
              <thead className="bg-[var(--admin-subtle)] text-xs text-[var(--admin-muted)]">
                <tr>
                  {[es ? 'Usuario' : 'User', es ? 'Acción' : 'Action', 'Plan', es ? 'Página' : 'Page', es ? 'Fecha (Kyiv)' : 'Time (Kyiv)', es ? 'Gestionar' : 'Manage'].map(label => (
                    <th key={label} scope="col" className="px-4 py-3 font-semibold">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--admin-line)]">
                {data.events.map(entry => (
                  <tr key={entry.id}>
                    <td className="max-w-xs break-words px-4 py-3">
                      {entry.user ? <>
                        <Link href={userProfileHref(entry.user)} className="font-semibold underline decoration-[var(--admin-line)] underline-offset-4 hover:text-[var(--admin-accent-hover)] focus-visible:outline focus-visible:outline-2">{entry.user.username}</Link>
                        {!entry.user.isAnonymous && <div className="text-xs text-[var(--admin-muted)]">{entry.user.email}</div>}
                        <div className="text-xs text-[var(--admin-muted)]">ID: {entry.user.id}</div>
                        {!entry.isAuthenticated && <div className="text-xs text-[var(--admin-muted)]">{es ? 'Invitado' : 'Guest'}</div>}
                      </> : <span className="text-[var(--admin-muted)]">{entry.isAuthenticated
                        ? (es ? 'Usuario desconocido' : 'Unknown user')
                        : (es ? 'Invitado' : 'Guest')}</span>}
                    </td>
                    <td className="px-4 py-3">{eventLabels[entry.event]}</td>
                    <td className="px-4 py-3">{entry.plan === 'yearly' ? (es ? 'Anual' : 'Yearly') : entry.plan === 'monthly' ? (es ? 'Mensual' : 'Monthly') : '—'}</td>
                    <td className="max-w-xs break-words px-4 py-3">{entry.pagePath}</td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums"><time dateTime={entry.createdAt}>{new Intl.DateTimeFormat(es ? 'es-ES' : 'en-GB', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Europe/Kyiv' }).format(new Date(entry.createdAt))}</time></td>
                    <td className="px-4 py-3">
                      <button type="button" className={`${buttonClass} text-red-600`} disabled={deleting} onClick={() => {
                        setDeleteError(null)
                        setDeleted(false)
                        setSelectedEntry(entry)
                      }}>
                        {es ? 'Eliminar' : 'Delete'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {!loading && !error && data && data.total > 0 && (
        <nav className="flex flex-wrap items-center justify-between gap-3 text-sm" aria-label={es ? 'Páginas de eventos' : 'Event pages'}>
          <span role="status">{(data.page - 1) * data.pageSize + 1}–{Math.min(data.page * data.pageSize, data.total)} / {data.total}</span>
          <div className="flex gap-2">
            <button type="button" className={buttonClass} disabled={deleting || data.page <= 1} onClick={() => goToPage(data.page - 1)}>{es ? 'Anterior' : 'Previous'}</button>
            <button type="button" className={buttonClass} disabled={deleting || data.page * data.pageSize >= data.total} onClick={() => goToPage(data.page + 1)}>{es ? 'Siguiente' : 'Next'}</button>
          </div>
        </nav>
      )}
      <CommunityDialog
        open={!!selectedEntry}
        title={es ? '¿Eliminar evento?' : 'Delete event?'}
        description={es ? 'Este evento se eliminará permanentemente. Esta acción no se puede deshacer.' : 'This event will be permanently deleted. This cannot be undone.'}
        variant="project-action"
        busy={deleting}
        onClose={() => { if (!deleting) setSelectedEntry(null) }}
      >
        {selectedEntry && <p className="break-words text-sm text-[var(--admin-secondary)]">
          {selectedEntry.user?.username ?? (es ? 'Usuario desconocido' : 'Unknown user')}
          {' · '}{eventLabels[selectedEntry.event]}
          {' · '}{selectedEntry.pagePath}
          {' · '}{new Intl.DateTimeFormat(es ? 'es-ES' : 'en-GB', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Europe/Kyiv' }).format(new Date(selectedEntry.createdAt))} (Kyiv)
        </p>}
        {deleteError && <p role="alert" className="text-sm text-red-600">{deleteError}</p>}
        <div className="mt-4 flex justify-end gap-3" aria-busy={deleting}>
          <button type="button" className={buttonClass} disabled={deleting} onClick={() => setSelectedEntry(null)}>{es ? 'Cancelar' : 'Cancel'}</button>
          <button type="button" className={`${buttonClass} min-w-[7rem] text-red-600`} disabled={deleting} onClick={() => void deleteEntry()}>
            {deleting ? (es ? 'Eliminando…' : 'Deleting…') : (es ? 'Eliminar' : 'Delete')}
          </button>
        </div>
      </CommunityDialog>
    </section>
  )
}
