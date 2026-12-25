/**
 * Post attachments. `JournalPost.images` keeps both kinds: images are
 * `/api/journal/images/<id>`, videos are Blob storage addresses with an extension.
 */
export const MAX_MEDIA = 4
export const IMAGE_BYTES = 2 * 1024 * 1024
export const VIDEO_BYTES = 50 * 1024 * 1024
export const imageTypes = ['image/png', 'image/jpeg', 'image/webp']
export const videoExtensions: Record<string, string> = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' }
export const mediaAccept = [...imageTypes, ...Object.keys(videoExtensions)].join(',')

const videoFile = /^[\w-]+\.(mp4|webm|mov)$/

export function isVideo(src: string) {
  return /^https?:\/\/.+\.(mp4|webm|mov)$/.test(src)
}

export function videoFolder(userId: string) {
  return `journal/videos/${userId}/`
}

/** Only files this account uploaded through the app count as its videos. */
export function ownsVideo(src: string, userId: string, storage: string) {
  const prefix = `${storage.replace(/\/+$/, '')}/${videoFolder(userId)}`
  return src.startsWith(prefix) && videoFile.test(src.slice(prefix.length))
}
