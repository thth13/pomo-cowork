import { seoSlugs } from '@/lib/seoRoutes'
export const reservedUsernames = new Set(['feed', 'login', 'signup', 'settings', 'pricing', 'blog', 'api', 'admin', 'rooms', 'sessions', 'users', 'projects', 'journal', 'discover', 'profile', 'support', 'terms', 'privacy', 'user', 'stats', 'statistics', 'habits', 'leaderboard', 'ranks', 'refund', ...seoSlugs])
const usernamePattern = new RegExp(String.raw`^[\p{L}\p{N}][\p{L}\p{N}\p{M} .'’_-]*$`, 'u')

export function validUsername(value: string) {
  return value.length >= 3 && value.length <= 30 && value.trim() === value
    && usernamePattern.test(value) && !reservedUsernames.has(value.toLowerCase())
}
export function slugify(value: string) {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').slice(0, 70).replace(/^-|-$/g, '') || 'project'
}
export const projectStatuses = (['PLANNING', 'BUILDING', 'PAUSED', 'COMPLETED', 'ARCHIVED'] as const)
export const postTypes = (['UPDATE', 'MILESTONE', 'WEEKLY_UPDATE'] as const)
export const milestoneTypes = (['CUSTOM', 'LAUNCHED', 'FIRST_USER', '100_USERS', 'FIRST_REVENUE', '100_MRR', '1000_MRR'] as const)
