import { NextRequest } from 'next/server'
import { groupUser, respond } from '@/lib/groups/request'
import { actOnGroup, getGroup, GroupProblem } from '@/lib/groups/server'
import { settleGroups } from '@/lib/groups/settle'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  return respond(async () => {
    const userId = await groupUser(request)
    if (userId) await settleGroups(userId)
    const session = await getGroup(params.id, userId)
    if (!session) throw new GroupProblem('missing')
    return { session }
  })
}

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  return respond(async () => {
    const userId = await groupUser(request, true)
    if (!userId) throw new GroupProblem('signin')
    const body = await request.json()
    await settleGroups(userId)
    return { session: await actOnGroup(params.id, userId, body) }
  })
}
