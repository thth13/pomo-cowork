import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('track')
  if (!id || !/^[a-zA-Z0-9]{22}$/.test(id)) return new NextResponse(null, { status: 400 })

  try {
    const url = new URL('https://open.spotify.com/oembed')
    url.searchParams.set('url', `https://open.spotify.com/track/${id}`)
    const response = await fetch(url, { signal: AbortSignal.timeout(5000), next: { revalidate: 86400 } })
    if (response.ok) {
      const { title } = await response.json()
      if (typeof title === 'string') return NextResponse.json({ title })
    }
  } catch { /* Playback can continue without metadata. */ }
  return new NextResponse(null, { status: 502 })
}
