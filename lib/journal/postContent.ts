/**
 * Feed features that live inside existing JournalPost columns, so they need no
 * schema changes: quoted posts are a trailing `[post:<id>]` marker in `content`,
 * hashtags are plain text, and the focus period is derived from statsFrom/statsTo.
 */
const DAY = 86400000
const quoteMarker = /\s*\[post:([a-z0-9-]{8,40})\]\s*$/i
const hashtag = new RegExp(String.raw`(^|\s)#([\p{L}\p{N}_]{2,40})`, 'gu')
const tagName = new RegExp(String.raw`^[\p{L}\p{N}_]{2,40}$`, 'u')
const letter = new RegExp(String.raw`\p{L}`, 'u')

export const FEED_POST_LIMIT = 1000
export const focusPeriods = ['day', 'week', 'total'] as const
export type FocusPeriod = typeof focusPeriods[number]

export function splitQuote(value: string): { content: string; quoteId: string | null } {
  const match = quoteMarker.exec(value)
  return match ? { content: value.slice(0, match.index), quoteId: match[1] } : { content: value, quoteId: null }
}

export function joinQuote(content: string, quoteId: string | null) {
  const text = splitQuote(content).content
  return quoteId ? `${text}\n\n[post:${quoteId}]`.trimStart() : text
}

/** Requires a letter, so "#1" stays ordinary text. */
export function validTag(value: string) {
  return tagName.test(value) && letter.test(value)
}

export function extractTags(content: string) {
  return Array.from(new Set(Array.from(content.matchAll(hashtag), match => match[2].toLowerCase()).filter(validTag)))
}

/** Exclusive length of a calendar period; the stored end is one millisecond earlier. */
export function periodEnd(period: 'day' | 'week', from: Date) {
  return new Date(from.getTime() + (period === 'day' ? DAY : 7 * DAY) - 1)
}

/** Older weekly posts end at their publication time, so only an exact day is a day. */
export function postPeriod(post: { statsFrom: string | Date | null; statsTo: string | Date | null }): FocusPeriod {
  if (!post.statsFrom) return 'total'
  const from = new Date(post.statsFrom)
  return post.statsTo && new Date(post.statsTo).getTime() === periodEnd('day', from).getTime() ? 'day' : 'week'
}

/** Local midnight today, or on Monday of the current week. */
export function localPeriodStart(period: 'day' | 'week', now = new Date()) {
  const offset = period === 'week' ? (now.getDay() + 6) % 7 : 0
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset)
}
