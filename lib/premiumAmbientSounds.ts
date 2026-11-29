export const premiumAmbientFormats = {
  forest: 'mp3',
  cafe: 'mp3',
  thunder: 'mp3',
  'brown-noise': 'mp3',
  'pink-noise': 'wav',
  'desk-fan': 'wav',
  'night-crickets': 'wav',
  'wind-chimes': 'wav',
} as const
export type PremiumAmbientId = keyof typeof premiumAmbientFormats
export const premiumAmbientIds = Object.keys(premiumAmbientFormats) as PremiumAmbientId[]

export function isPremiumAmbientSound(id: string): id is PremiumAmbientId {
  return premiumAmbientIds.some(sound => sound === id)
}
