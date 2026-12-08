import type { Prisma } from '@prisma/client'

export function adminChatMessagesWhere(adminId: string): Prisma.ChatMessageWhereInput {
  return {
    type: 'message',
    OR: [
      { roomId: null },
      { room: { OR: [
        { privacy: 'PUBLIC' },
        { ownerId: adminId },
        { members: { some: { userId: adminId } } },
      ] } },
    ],
  }
}
