export const supportReplySelect = {
  id: true,
  message: true,
  fromTeam: true,
  createdAt: true,
  readAt: true,
} as const

interface ThreadDates {
  createdAt: Date
  replies: { createdAt: Date }[]
}

const lastActivity = ({ createdAt, replies }: ThreadDates) =>
  Math.max(createdAt.getTime(), ...replies.map((reply) => reply.createdAt.getTime()))

export const byLastActivity = (a: ThreadDates, b: ThreadDates) => lastActivity(b) - lastActivity(a)
