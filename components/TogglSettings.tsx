'use client'

import { useState } from 'react'
import { ChevronRight, Link2, RefreshCw } from 'lucide-react'
import CommunityDialog from '@/components/CommunityDialog'
import useSWR from 'swr'
import { useAuthStore } from '@/store/useAuthStore'

interface Status {
  workspace: string | null
  pending: number
  failed: string | null
}

async function togglRequest(token: string, method = 'GET', body?: object) {
  const response = await fetch('/api/integrations/toggl', {
    method,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    cache: 'no-store',
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? 'Could not load Toggl settings.')
  return data
}

interface LocalProject {
  kind: 'work' | 'journal'
  id: string
  name: string
  remoteId: string | null
}

interface ProjectOptions {
  workspaceId: string
  remote: { id: string, name: string }[]
  local: LocalProject[]
}

function ProjectMappings({ auth, workspace }: { auth: string, workspace: string }) {
  const { data: options, error: loadError, isValidating, mutate } = useSWR<ProjectOptions>(
    ['toggl-projects', auth, workspace],
    () => togglRequest(auth, 'POST', { action: 'projects' }),
    { revalidateOnFocus: false },
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save(project: LocalProject, value: string) {
    if (!options) return
    setBusy(true)
    setError('')
    const remoteId = value || null
    try {
      await togglRequest(auth, 'POST', {
        action: 'map', workspaceId: options.workspaceId, kind: project.kind, localId: project.id, remoteId,
      })
      await mutate({ ...options, local: options.local.map(row => row === project ? { ...row, remoteId } : row) }, false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save project mapping.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="toggl-projects" aria-labelledby="toggl-projects-title">
      <header className="toggl-projects-heading">
        <h3 id="toggl-projects-title">Project mapping</h3>
        <button type="button" className="toggl-refresh" aria-label="Refresh projects" title="Refresh projects"
          disabled={busy || isValidating} onClick={() => void mutate()}>
          <RefreshCw size={14} aria-hidden="true" />
        </button>
      </header>
      {!options && !loadError && <p role="status">Loading projects…</p>}
      {options && <>
        {options.local.length === 0 ? <p>Create a PomoCowork project to link it to Toggl.</p> :
          <p>Choose a Toggl project for future sessions.</p>}
        {options.remote.length === 0 && options.local.length > 0 && (
          <p>No active Toggl projects available for time tracking in <strong>{workspace}</strong>.</p>
        )}
        {options.local.map(project => (
          <label key={project.kind + project.id} className="toggl-project-row">
            <span>{project.name}{project.kind === 'journal' && <small>Journal</small>}</span>
            <select className="settings-input" disabled={busy} value={project.remoteId ?? ''}
              onChange={event => void save(project, event.target.value)}>
              <option value="">No Toggl project</option>
              {project.remoteId && !options.remote.some(row => row.id === project.remoteId) &&
                <option value={project.remoteId} disabled>Unavailable Toggl project (#{project.remoteId})</option>}
              {options.remote.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
            </select>
          </label>
        ))}
      </>}
      {busy && <p role="status">Saving…</p>}
      {(error || loadError) && <p role="alert">{error || 'Could not load projects.'}</p>}
    </section>
  )
}

export default function TogglSettings() {
  const [open, setOpen] = useState(false)
  const auth = useAuthStore(state => state.token)
  const { data, error, mutate } = useSWR<Status>(open && auth ? ['toggl-settings', auth] : null,
    () => togglRequest(auth!), {
      refreshInterval: status => status?.pending ? 30000 : 0,
    })
  const [token, setToken] = useState('')
  const [spaces, setSpaces] = useState<{ id: string, name: string }[]>([])
  const [workspaceId, setWorkspaceId] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function submit(action: 'list' | 'connect' | 'disconnect' | 'retry') {
    if (!auth || busy) return
    if (action === 'disconnect' && data?.pending && !window.confirm('Disconnect Toggl and discard the remaining queued entries?')) return
    setBusy(true)
    setMessage('')
    try {
      if (action === 'list') {
        const { workspaces } = await togglRequest(auth, 'POST', { token })
        setSpaces(workspaces)
        setWorkspaceId(workspaces[0]?.id ?? '')
        if (!workspaces.length) setMessage('No workspaces are available for this token.')
      } else {
        if (action === 'connect') await togglRequest(auth, 'POST', { token, workspaceId })
        if (action === 'disconnect') await togglRequest(auth, 'DELETE')
        if (action === 'retry') await togglRequest(auth, 'POST', { action })
        setToken('')
        setSpaces([])
        await mutate()
      }
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Could not update Toggl settings.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className="toggl-launch" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Link2 size={15} aria-hidden="true" /> Toggl Track <ChevronRight size={14} aria-hidden="true" />
      </button>
      <CommunityDialog open={open} title="Toggl Track" busy={busy} dismissOnBackdrop
        onClose={() => { setOpen(false); setToken(''); setSpaces([]); setMessage('') }}>
        <div className="toggl-settings">

          {data?.workspace ? (
            <>
              <div className="toggl-workspace"><small>Connected workspace</small><strong>{data.workspace}</strong></div>
              {auth && <ProjectMappings auth={auth} workspace={data.workspace} />}
              {data.pending > 0 && <p role="status">Sessions waiting to sync: {data.pending}</p>}
              {data.failed && <div>
                <p>Last sync attempt failed ({data.failed}). Queued sessions will be retried when you stop a timer.</p>
                <button type="button" className="settings-button" disabled={busy} onClick={() => submit('retry')}>Retry sync</button>
              </div>}
              <button type="button" className="toggl-disconnect" disabled={busy} onClick={() => submit('disconnect')}>Disconnect Toggl</button>
            </>
          ) : data ? (
            <form className="space-y-3" onSubmit={event => { event.preventDefault(); void submit(spaces.length ? 'connect' : 'list') }}>
              <p>Send completed pomodoros and tracked work time to your Toggl workspace.</p>
              <label className="block" htmlFor="toggl-token">Personal API token</label>
              <input className="settings-input" id="toggl-token" type="password" autoComplete="off" required
                value={token} disabled={busy} onChange={event => { setToken(event.target.value); setSpaces([]); setMessage('') }} />
              <div className="toggl-token-help">
                <a className="underline" href="https://track.toggl.com/profile" target="_blank" rel="noreferrer" aria-describedby="toggl-token-tooltip">
                  Find your token in your Toggl profile
                </a>
                <span id="toggl-token-tooltip" className="toggl-token-tooltip" role="tooltip">
                  Your API token is at the very bottom of your Toggl profile page.
                </span>
              </div>
              {spaces.length > 0 && <>
                <label className="block" htmlFor="toggl-workspace">Workspace</label>
                <select className="settings-input" id="toggl-workspace" disabled={busy} value={workspaceId} onChange={event => setWorkspaceId(event.target.value)}>
                  {spaces.map(space => <option key={space.id} value={space.id}>{space.name}</option>)}
                </select>
              </>}
              <button type="submit" className="settings-button settings-button-primary" disabled={!token.trim() || busy}>
                {busy ? 'Please wait…' : spaces.length ? 'Connect Toggl' : 'Load workspaces'}
              </button>
            </form>
          ) : !error && <p role="status">Loading Toggl settings…</p>}
          {(message || error) && <p role="alert">{message || 'Could not load Toggl settings.'}</p>}
        </div>
      </CommunityDialog>
    </>
  )
}
