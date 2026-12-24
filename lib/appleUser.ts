import type { AppleProfile } from '@/lib/appleSignIn'
import { prisma } from '@/lib/db'
import { resolveGoogleUser } from '@/lib/googleUser'

/** Finds or creates the account of an Apple sign-in. Returns null when a new person shares no email address. */
export async function resolveAppleUser(profile: AppleProfile, name: string | undefined, anonymousId: string | null) {
  const { id, email, refreshToken, isPrivateEmail } = profile
  const known = await prisma.appleIdentity.findUnique({ where: { id }, select: { user: { include: { settings: true } } } })
  if (!known && !email) return null

  // The first sign-in links by verified email, as with Google. Later ones don't depend on it.
  const user = known?.user ?? (await resolveGoogleUser({ email: email!, name, isPrivateEmail }, anonymousId)).user
  await prisma.appleIdentity.upsert({
    where: { id },
    create: { id, userId: user.id, refreshToken },
    update: refreshToken ? { refreshToken } : {},
  })
  return user
}
