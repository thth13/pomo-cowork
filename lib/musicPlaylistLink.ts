export interface MusicPlaylistLink {
  provider: 'Spotify' | 'YouTube'
  url: string
  embedUrl: string
}

const youtubeHosts = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'])

export function parseMusicPlaylistLink(input: string): MusicPlaylistLink | null {
  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    return null
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) return null

  if (url.hostname === 'open.spotify.com') {
    const match = url.pathname.match(/^\/(?:intl-[a-zA-Z-]+\/)?(?:embed\/)?playlist\/([a-zA-Z0-9]{22})\/?$/)
    if (!match) return null
    return {
      provider: 'Spotify',
      url: `https://open.spotify.com/playlist/${match[1]}`,
      embedUrl: `https://open.spotify.com/embed/playlist/${match[1]}`,
    }
  }

  const id = url.searchParams.get('list')
  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) return null
  const playlistPage = youtubeHosts.has(url.hostname) && /^\/(?:playlist|watch|embed\/videoseries)\/?$/.test(url.pathname)
  const sharedVideo = url.hostname === 'youtu.be' && /^\/[a-zA-Z0-9_-]+\/?$/.test(url.pathname)
  if (!playlistPage && !sharedVideo) return null
  return {
    provider: 'YouTube',
    url: `https://www.youtube.com/playlist?list=${id}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/videoseries?list=${id}`,
  }
}
