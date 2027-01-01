import type { MediaItem } from '@/api'

/** 燈箱只放圖片（影片在原位播放）：濾掉影片，並把「第幾個媒體」換算成「第幾張圖」 */
export function photosForLightbox(media: MediaItem[], index: number) {
  const photos = media.filter((m) => m.type === 'photo')
  return { media: photos, initialIndex: Math.max(0, photos.indexOf(media[index])) }
}
