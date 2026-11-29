import { CloudRain, Flame, Wind, Waves, Trees, Coffee, CloudLightning, Radio, AudioWaveform, Fan, Moon, Music } from 'lucide-react'

import { premiumAmbientIds } from './premiumAmbientSounds'

const premiumIcons = { forest: Trees, cafe: Coffee, thunder: CloudLightning, 'brown-noise': Radio, 'pink-noise': AudioWaveform, 'desk-fan': Fan, 'night-crickets': Moon, 'wind-chimes': Music }

export const ambientSounds = [
  { id: 'rain', src: '/audio/ambient/rain.mp3', icon: CloudRain },
  { id: 'fireplace', src: '/audio/ambient/fireplace.mp3', icon: Flame },
  { id: 'wind', src: '/audio/ambient/wind.mp3', icon: Wind },
  { id: 'ocean', src: '/audio/ambient/ocean.mp3', icon: Waves },
  ...premiumAmbientIds.map(id => ({ id, src: `/api/ambient-sounds?id=${id}`, icon: premiumIcons[id] })),
] as const

export type AmbientSoundId = typeof ambientSounds[number]['id']
export type AmbientPreferences = {
  master: number
  tracks: Record<AmbientSoundId, { enabled: boolean; volume: number }>
}
export const defaultAmbientPreferences = (): AmbientPreferences => ({
  master: 70,
  tracks: Object.fromEntries(ambientSounds.map(({ id }) => [id, { enabled: false, volume: 50 }])) as AmbientPreferences['tracks'],
})
export const ambientVolume = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : fallback
