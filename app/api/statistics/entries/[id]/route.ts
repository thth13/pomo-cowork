import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { deleteSession } from '@/lib/deleteSession'
import { requireProUser } from '@/lib/premiumRequest'
import { getEffectiveMinutes, getSessionAttributionDate, getSessionEnd } from '@/lib/sessionStats'
import { entryStatus, finishedEntries, originalStatus, MAX_ENTRY_MINUTES, MAX_ENTRY_NAME, MIN_ENTRY_DATE } from '@/lib/timeEntries'

export const dynamic = 'force-dynamic'

const invalid = (error: string) => NextResponse.json({ error }, { status: 400 })
const notFound = () => NextResponse.json({ error: 'Entry not found' }, { status: 404 })

// Experience and streaks were awarded when the timer ended; edits leave them alone.
export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const userId = await requireProUser(request)
    if (userId instanceof NextResponse) return userId

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') return invalid('Invalid entry')
    const { start, minutes, work } = body
    const newStart = start === undefined ? null : new Date(typeof start === 'string' ? start : '')
    if (newStart && !(newStart >= new Date(MIN_ENTRY_DATE))) return invalid('Invalid start')
    if (minutes !== undefined && (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_ENTRY_MINUTES)) return invalid('Invalid duration')

    const data: Prisma.PomodoroSessionUncheckedUpdateInput = {}
    if (work !== undefined) {
      if (!work || typeof work !== 'object') return invalid('Invalid project')
      if (work.projectId === null) {
        const name = typeof work.name === 'string' ? work.name.trim() : ''
        if (!name || name.length > MAX_ENTRY_NAME) return invalid('Invalid name')
        Object.assign(data, { task: name, projectName: null, workProjectId: null, taskRecordId: null, projectId: null })
      } else {
        if (typeof work.projectId !== 'string' || (work.taskId !== null && typeof work.taskId !== 'string')) return invalid('Invalid project')
        const project = await prisma.task.findFirst({ where: { id: work.projectId, userId, parentId: null }, select: { id: true, title: true } })
        if (!project) return invalid('Project not found')
        const task = work.taskId === null ? null
          : await prisma.task.findFirst({ where: { id: work.taskId, userId, parentId: project.id }, select: { id: true, title: true } })
        if (work.taskId !== null && !task) return invalid('Task not found')
        Object.assign(data, {
          task: task?.title ?? project.title, projectName: project.title,
          workProjectId: project.id, taskRecordId: task?.id ?? null, projectId: null,
        })
      }
    }

    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT 1::int AS lock_acquired FROM pg_advisory_xact_lock(hashtext(${userId}))`
      const entry = await tx.pomodoroSession.findFirst({ where: { id: params.id, userId, ...finishedEntries } })
      if (!entry) return 'missing'

      const oldStart = getSessionAttributionDate(entry)
      const from = newStart ?? oldStart
      if (minutes !== undefined) {
        const end = new Date(from.getTime() + minutes * 60_000)
        if (end > new Date()) return 'future'
        // Compare with the timer's own result, so that raising the time in steps changes nothing.
        const recordedMinutes = entry.recordedMinutes ?? getEffectiveMinutes(entry)
        Object.assign(data, {
          recordedMinutes, status: entryStatus(entry.status, minutes > recordedMinutes),
          originalStartedAt: from, startedAt: from, endedAt: end,
          completedAt: originalStatus(entry.status) === 'COMPLETED' ? end : null,
          pausedAt: null, remainingSeconds: 0, duration: minutes,
        })
      } else if (newStart) {
        // Move the whole entry, so its pauses and recorded duration stay as they were.
        const offset = from.getTime() - oldStart.getTime()
        const move = (date: Date | null) => date && new Date(date.getTime() + offset)
        if ((move(getSessionEnd(entry)) ?? from) > new Date()) return 'future'
        Object.assign(data, {
          originalStartedAt: from, startedAt: move(entry.startedAt), endedAt: move(entry.endedAt),
          completedAt: move(entry.completedAt), pausedAt: move(entry.pausedAt),
        })
      }
      await tx.pomodoroSession.update({ where: { id: entry.id }, data })
      return 'saved'
    })
    if (result === 'missing') return notFound()
    if (result === 'future') return invalid('FUTURE')
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Update time entry error:', error)
    return NextResponse.json({ error: 'Unable to save the entry' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const userId = await requireProUser(request)
    if (userId instanceof NextResponse) return userId
    const entry = await prisma.pomodoroSession.findFirst({ where: { id: params.id, userId, ...finishedEntries } })
    if (!entry) return notFound()
    await deleteSession(entry)
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Delete time entry error:', error)
    return NextResponse.json({ error: 'Unable to delete the entry' }, { status: 500 })
  }
}
