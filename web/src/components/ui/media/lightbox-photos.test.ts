import { expect, it } from 'vitest'
import type { MediaItem } from '@/api'
import { photosForLightbox } from './lightbox-photos'

const v: MediaItem = { url: 'v.mp4', type: 'video' }
const a: MediaItem = { url: 'a.jpg', type: 'photo' }
const b: MediaItem = { url: 'b.jpg', type: 'photo' }

it('濾掉影片，索引換算成圖片的順序', () => {
  expect(photosForLightbox([v, a, b], 2)).toEqual({ media: [a, b], initialIndex: 1 })
  expect(photosForLightbox([v, a], 0)).toEqual({ media: [a], initialIndex: 0 })
})
