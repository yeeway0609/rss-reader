import type { MediaItem } from '@/api'

export function photosForLightbox(media: MediaItem[], index: number) {
  const photos = media.filter((m) => m.type === 'photo')
  return { media: photos, initialIndex: Math.max(0, photos.indexOf(media[index])) }
}
