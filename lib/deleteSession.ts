import type { PomodoroSession } from '@prisma/client'
import { prisma } from '@/lib/db'
import { notifyChatRemoval } from '@/lib/chatRemoval'

/** Deletes a session together with the chat messages it posted. */
export async function deleteSession(session: PomodoroSession) {
  // Messages carry no session ID, so match the task and the time around the session.
  const timeBuffer = 10000
  const chatWhere = {
    userId: session.userId,
    roomId: session.roomId ?? null,
    actionTask: session.task,
    actionType: { in: ['work_start', 'session_complete', 'time_tracking_start'] },
    createdAt: {
      gte: new Date(session.startedAt.getTime() - timeBuffer),
      lte: new Date((session.completedAt ?? session.startedAt).getTime() + timeBuffer),
    },
  }
  const messages = await prisma.chatMessage.findMany({ where: chatWhere, select: { id: true } })
  await prisma.chatMessage.deleteMany({ where: chatWhere })
  await prisma.pomodoroSession.delete({ where: { id: session.id } })

  const removedMessageIds = messages.map(message => message.id)
  await notifyChatRemoval(removedMessageIds)
  return removedMessageIds
}
