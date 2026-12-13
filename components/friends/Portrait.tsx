'use client'

import Image from 'next/image'
import { useState } from 'react'
import { useAuthStore } from '@/store/useAuthStore'

type Member = { username: string; displayName?: string | null; avatarUrl?: string | null }

export function Portrait({ person, size = 40 }: { person: Member; size?: number }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const { avatarUrl } = person
  if (avatarUrl && avatarUrl !== failedUrl) {
    return <Image src={avatarUrl} alt="" width={size} height={size} className="aspect-square rounded-full object-cover"
      onError={() => setFailedUrl(avatarUrl)} />
  }
  const name = person.displayName?.trim() || person.username
  return <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" className="rounded-full">
    <rect width="40" height="40" fill="var(--pixel-paper)" />
    <text x="20" y="21" textAnchor="middle" dominantBaseline="central" fontSize="19" fontWeight="600"
      fill="var(--pixel-ink)">{Array.from(name)[0]?.toUpperCase()}</text>
  </svg>
}

export function MyPortrait({ size }: { size: number }) {
  const user = useAuthStore(state => state.user)
  return user ? <Portrait person={user} size={size} /> : <PixelHeart />
}

export function PixelPortrait({ kind }: { kind: 'tomato' | 'cat' }) {
  const cat = kind === 'cat'
  const [paper, fur, edge] = cat
    ? ['#ffe8c5', '#ef9952', '#9b4e32']
    : ['#fde0d5', '#ef6853', '#a93536']
  return <svg width="24" height="24" viewBox="0 0 20 20" aria-hidden="true" shapeRendering="crispEdges" focusable="false">
    <path fill={paper} d="M0 0h20v20H0z" />
    <g fill={edge}>
      {cat && <path d="M3 4h2v1h2v1h1v3H3zM17 4h-2v1h-2v1h-1v3h5z" />}
      <path d="M6 6h8v1h2v1h1v2h1v5h-1v1h-1v1h-2v1H6v-1H4v-1H3v-1H2v-5h1V8h1V7h2z" />
    </g>
    <g fill={fur}>
      <path d="M6 7h8v1h2v1h1v6h-1v1h-2v1H6v-1H4v-1H3V9h1V8h2z" />
      {cat && <path d="M4 6h1v1h2v2H4zM16 6h-1v1h-2v2h3z" />}
    </g>
    {cat && <>
      <path fill={edge} d="M8 7h1v2H8zM11 7h1v2h-1zM3 10h2v1H3zM15 10h2v1h-2z" />
      <path fill="#fff6de" d="M8 12h4v1h2v3H6v-3h2zM7 16h6v1H7z" />
    </>}
    {!cat && <path fill="#49804e" d="M9 3h2v3h2V5h3v2h-3v1h-2v1H9V8H7V7H4V5h3v1h2z" />}
    <path fill="#392b39" d="M6 11h2v2H6zM12 11h2v2h-2z" />
    <path fill="#ef9287" d="M4 13h2v1H4zM14 13h2v1h-2z" />
    <path fill="#48313a" d="M9 13h2v1H9zM8 14h1v1H8zM11 14h1v1h-1z" />
  </svg>
}

export function PixelHeart() {
  return <svg width="20" height="18" aria-hidden="true" viewBox="0 0 10 9" shapeRendering="crispEdges">
    <path fill="#d85248" d="M1 1h1V0h2v1h2V0h2v1h1v1h1v3H9v1H8v1H7v1H6v1H4V8H3V7H2V6H1V5H0V2h1z" />
    <path fill="#ff8271" d="M1 2h1V1h2v1h2V1h2v1h1v2H8v1H7v1H6v1H4V6H3V5H2V4H1z" />
    <path fill="#fff5d9" d="M2 2h2v1H2z" />
  </svg>
}
