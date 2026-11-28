import crypto from 'crypto'
import { prisma } from '@/lib/db'
import { validUsername } from '@/lib/journal/validation'

export const isUsernameTaken = async (username: string, excludeUserId?: string): Promise<boolean> => {
  const existing = await prisma.user.findFirst({
    where: {
      username: { equals: username, mode: 'insensitive' },
      ...(excludeUserId ? { NOT: { id: excludeUserId } } : {}),
    },
    select: { id: true },
  })

  return Boolean(existing)
}

export const generateUniqueUsername = async (base: string): Promise<string> => {
  const name = validUsername(base) ? base : `user-${crypto.randomBytes(3).toString('hex')}`
  if (!await isUsernameTaken(name)) return name

  for (let attempt = 1; ; attempt++) {
    const suffix = attempt <= 50 ? `-${attempt}` : `-${crypto.randomBytes(3).toString('hex')}`
    const prefix = name.slice(0, 30 - suffix.length).replace(/[\uD800-\uDBFF]$/, '')
    const candidate = prefix + suffix
    if (!await isUsernameTaken(candidate)) return candidate
  }
}
