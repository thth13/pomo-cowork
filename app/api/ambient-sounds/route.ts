import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { NextRequest } from 'next/server'
import { premiumRequestUserId } from '@/lib/premiumRequest'
import { prisma } from '@/lib/db'
import { isPremiumAmbientSound, premiumAmbientFormats } from '@/lib/premiumAmbientSounds'
import { hasActiveProAccess } from '@/lib/proAccess'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('id') ?? ''
  if (!isPremiumAmbientSound(id)) return new Response(null, { status: 404 })
  const userId = await premiumRequestUserId(request)
  if (!userId) return new Response(null, { status: 401 })
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isPro: true, proExpiresAt: true },
  })
  if (!hasActiveProAccess(user)) return new Response(null, { status: 403 })
  const format = premiumAmbientFormats[id]
  const bytes = await readFile(path.join(process.cwd(), 'assets/ambient-premium', `${id}.${format}`))
  return new Response(new Uint8Array(bytes), {
    headers: { 'Content-Type': format === 'mp3' ? 'audio/mpeg' : 'audio/wav', 'Cache-Control': 'private, no-store' },
  })
}
