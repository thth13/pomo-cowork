import { normalizeChatText } from '@/lib/chatPosting'

// Slurs, sexual solicitation and calls to self-harm. Ordinary swearing is left to reports.
const STEMS = [
  // English
  'nigger', 'nigga', 'faggot', 'tranny', 'kike', 'wetback', 'childporn',
  // Russian and Ukrainian
  'пидор', 'пидар', 'підор', 'підар', 'педик(?!ю|ул)', 'хохол', 'хохл(?!ом)', 'чурк', 'черножоп', 'чорножоп', 'жидовск', 'жидівськ', 'ниггер',
  // Spanish
  'maricón', 'maricon', 'sudaca',
]
const PHRASES = [
  'kill yourself', 'kys', 'child porn', 'send nudes', 'убей себя', 'убейся', 'выпились', 'вбий себе', 'детское порно', 'дитяче порно', 'mátate', 'suicídate',
]

const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:(?:${STEMS.join('|')})\\p{L}*|(?:${PHRASES.join('|')})(?![\\p{L}\\p{N}]))`, 'u')
const LOOKALIKES: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '@': 'a', $: 's' }

/** Whether a chat message contains language that may not be posted. */
export function isObjectionable(text: string) {
  const normalized = normalizeChatText(text)
  return pattern.test(normalized) || pattern.test(normalized.replace(/[01345@$]/g, (character) => LOOKALIKES[character]))
}
