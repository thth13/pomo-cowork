import { NextRequest } from 'next/server'
import { groupUser, respond } from '@/lib/groups/request'
import { GroupProblem, groupHistory } from '@/lib/groups/server'
import { settleGroups } from '@/lib/groups/settle'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  return respond(async () => {
    const userId = await groupUser(request)
    if (!userId) throw new GroupProblem('signin')
    const timezone = request.nextUrl.searchParams.get('timezone') || 'UTC'
    try { new Intl.DateTimeFormat('en', { timeZone: timezone }) } catch { throw new GroupProblem('invalid') }
    await settleGroups(userId)
    return { history: await groupHistory(userId, timezone) }
  })
}
