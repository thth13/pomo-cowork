import { NextRequest, NextResponse } from 'next/server'
import { adminChatMessagesWhere } from '@/lib/adminChat'
import { getAuthorizedAdmin } from '@/lib/adminRequest'
import { notifyChatRemoval } from '@/lib/chatRemoval'
import { prisma } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function DELETE(request: NextRequest) {
  try {
    const admin = await getAuthorizedAdmin(request)
    if (admin instanceof NextResponse) return admin

    const id = request.nextUrl.searchParams.get('id')?.trim()
    if (!id || id.length > 128) {
      return NextResponse.json({ error: 'A valid chat message ID is required.' }, { status: 400 })
    }

    const { count } = await prisma.chatMessage.deleteMany({
      where: { ...adminChatMessagesWhere(admin.id), id },
    })
    if (!count) {
      return NextResponse.json({ error: 'This chat message is no longer available. Refresh the list.' }, { status: 404 })
    }

    await notifyChatRemoval([id])
    return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('Admin chat message deletion failed:', error)
    return NextResponse.json({ error: 'Could not delete this chat message. Please retry.' }, { status: 500 })
  }
}
