import { NextRequest, NextResponse } from 'next/server'
import { getTokenFromHeader, verifyToken } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { encryptTogglToken, flushTogglExports, listTogglProjects, listTogglWorkspaces, TogglConfigurationError, TogglError } from '@/lib/toggl'

export const dynamic = 'force-dynamic'

async function account(request: NextRequest) {
  const token = getTokenFromHeader(request.headers.get('authorization'))
  const payload = token && verifyToken(token)
  if (!payload) return null
  return prisma.user.findFirst({ where: { id: payload.userId, isAnonymous: false }, select: { id: true } })
}

const error = (message: string, status: number) => NextResponse.json({ error: message }, { status })

interface ProjectChoice {
  action: 'projects' | 'map'
  kind?: 'work' | 'journal'
  localId?: string
  remoteId?: string | null
  workspaceId?: string
}

async function projectSettings(userId: string, choice: ProjectChoice) {
  const connection = await prisma.togglConnection.findUnique({ where: { userId } })
  if (!connection) return error('Connect Toggl first.', 409)
  const listing = choice.action === 'projects'
  const { localId, kind, remoteId } = choice
  if (!listing && (typeof localId !== 'string' || !localId || !['work', 'journal'].includes(kind ?? '') ||
      (remoteId !== null && typeof remoteId !== 'string') || choice.workspaceId !== connection.workspaceId)) {
    return error('Refresh the project list and choose a project.', 400)
  }

  const remote = listing || remoteId !== null ? await listTogglProjects(connection) : []
  if (listing) {
    const selection = { select: { togglProjectId: true } } as const
    const [work, journal] = await Promise.all([
      prisma.task.findMany({ where: { userId, parentId: null }, select: { id: true, title: true, togglMapping: selection }, orderBy: { title: 'asc' } }),
      prisma.project.findMany({ where: { userId, workProjectId: null }, select: { id: true, name: true, togglMapping: selection }, orderBy: { name: 'asc' } }),
    ])
    return NextResponse.json({ workspaceId: connection.workspaceId, remote, local: [
      ...work.map(row => ({ kind: 'work', id: row.id, name: row.title, remoteId: row.togglMapping?.togglProjectId ?? null })),
      ...journal.map(row => ({ kind: 'journal', id: row.id, name: row.name, remoteId: row.togglMapping?.togglProjectId ?? null })),
    ] })
  }
  if (remoteId !== null && !remote.some(row => row.id === remoteId)) return error('Choose an available Toggl project.', 400)
  if (!localId || remoteId === undefined) return error('Choose a project.', 400)
  return prisma.$transaction(async tx => {
    // Keep the workspace checked above connected until the mapping has been saved.
    const connected = await tx.$queryRaw<{ userId: string }[]>`
      SELECT "userId" FROM "toggl_connections"
      WHERE "userId" = ${userId} AND "workspaceId" = ${connection.workspaceId} AND "tokenCipher" = ${connection.tokenCipher}
      FOR SHARE
    `
    if (!connected.length) return error('Toggl connection changed. Refresh settings.', 409)
    const work = kind === 'work'
    const owner = work
      ? await tx.task.findFirst({ where: { id: localId, userId, parentId: null }, select: { id: true } })
      : await tx.project.findFirst({ where: { id: localId, userId, workProjectId: null }, select: { id: true } })
    if (!owner) return error('Project no longer available.', 404)
    const key = work ? { workProjectId: localId } : { projectId: localId }
    if (remoteId === null) {
      await tx.togglProjectMapping.deleteMany({ where: { userId, ...key } })
    } else {
      await tx.togglProjectMapping.upsert({
        where: key, create: { userId, ...key, togglProjectId: remoteId }, update: { togglProjectId: remoteId },
      })
    }
    return NextResponse.json({ ok: true })
  })
}

export async function GET(request: NextRequest) {
  const user = await account(request)
  if (!user) return error('Sign in to connect Toggl.', 401)
  const connection = await prisma.togglConnection.findUnique({
    where: { userId: user.id }, select: { workspaceName: true, _count: { select: { exports: true } } },
  })
  const failed = connection && await prisma.togglExport.findFirst({
    where: { userId: user.id, lastError: { not: null } }, select: { lastError: true },
  })
  return NextResponse.json({ workspace: connection?.workspaceName ?? null, pending: connection?._count.exports ?? 0, failed: failed?.lastError ?? null })
}

export async function POST(request: NextRequest) {
  const user = await account(request)
  if (!user) return error('Sign in to connect Toggl.', 401)
  const body = await request.json().catch(() => null)
  if (body?.action === 'projects' || body?.action === 'map') {
    try {
      return await projectSettings(user.id, body)
    } catch (cause) {
      if (cause instanceof TogglError && [402, 429].includes(cause.status)) return error('Toggl request limit reached. Try again later.', 429)
      return error('Could not update project settings. Check your connection and try again.', 503)
    }
  }
  if (body?.action === 'retry') {
    await flushTogglExports(user.id)
    return NextResponse.json({ ok: true })
  }
  const token = typeof body?.token === 'string' ? body.token.trim() : ''
  if (!token || token.length > 256 || token.includes(':')) return error('Enter a valid API token.', 400)
  try {
    const workspaces = await listTogglWorkspaces(token)
    if (body.workspaceId === undefined) return NextResponse.json({ workspaces })
    const selected = workspaces.find(space => space.id === body.workspaceId)
    if (!selected) return error('Choose an available workspace.', 400)
    const result = await prisma.togglConnection.createMany({ skipDuplicates: true, data: [{
      userId: user.id, tokenCipher: encryptTogglToken(token, user.id),
      workspaceId: selected.id, workspaceName: selected.name,
    }] })
    if (!result.count) return error('Toggl is already connected. Refresh settings.', 409)
    return NextResponse.json({ ok: true })
  } catch (cause) {
    if (cause instanceof TogglConfigurationError) return error('Toggl token storage is unavailable. Configure TOGGL_ENCRYPTION_KEY on the server.', 503)
    if (cause instanceof TogglError && [401, 403].includes(cause.status)) return error('Toggl rejected this API token.', 400)
    if (cause instanceof TogglError && [402, 429].includes(cause.status)) return error('Toggl is limiting requests. Try again later.', 429)
    return error('Could not connect to Toggl. Check the server configuration or try again later.', 503)
  }
}

export async function DELETE(request: NextRequest) {
  const user = await account(request)
  if (!user) return error('Sign in to disconnect Toggl.', 401)
  await prisma.togglConnection.deleteMany({ where: { userId: user.id } })
  return NextResponse.json({ ok: true })
}
