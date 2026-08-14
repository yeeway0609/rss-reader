// 對應 Folo modules/feed/feed-icon.tsx：Radix Avatar（favicon → 字母漸層 fallback，delayMs 200）
import * as AvatarPrimitive from '@radix-ui/react-avatar'
import { cn } from '../../lib/cn'

// Folo 用自家 icons.folo.is 代理；這裡沿用同一服務（公開端點），失敗時退回字母頭像
function faviconSrc(siteUrl: string | null | undefined): string | null {
  if (!siteUrl) return null
  try {
    const { host } = new URL(siteUrl)
    return `https://icons.folo.is/${host}`
  } catch {
    return null
  }
}

// getBackgroundGradient 的簡化版：由字串雜湊出色相
function gradientFor(text: string): string {
  let hash = 0
  for (const ch of text) hash = (hash * 31 + ch.charCodeAt(0)) | 0
  const hue = Math.abs(hash) % 360
  return `linear-gradient(to top, hsl(${hue} 70% 45%) 0%, hsl(${hue} 72% 62%) 99%, hsl(${hue} 75% 80%) 100%)`
}

/* Folo feed-icon.tsx 的 getBorderRadius */
const borderRadius = (size: number) => {
  if (size <= 24) return 'rounded-sm'
  if (size <= 32) return 'rounded-md'
  if (size <= 48) return 'rounded-lg'
  return 'rounded-xl'
}

interface Props {
  title: string
  siteUrl: string | null | undefined
  /** feed 頻道圖（優先於 favicon，對應 Folo 的 target.image） */
  image?: string | null
  size?: number
  className?: string
  noMargin?: boolean
}

export function FeedIcon({ title, siteUrl, image, size = 20, className, noMargin }: Props) {
  const src = image || faviconSrc(siteUrl)
  const fallback = (
    <span
      style={{ backgroundImage: gradientFor(title || '?') }}
      className="flex size-full items-center justify-center rounded-sm text-white"
    >
      <span style={{ fontSize: size / 2 }}>{title?.[0] ?? '?'}</span>
    </span>
  )

  return (
    <AvatarPrimitive.Root
      style={{ width: size, height: size }}
      className={cn('flex shrink-0 [&_*]:select-none', !noMargin && 'mr-2', className)}
    >
      {src && (
        <AvatarPrimitive.Image
          src={src}
          loading="lazy"
          className={cn('size-full object-cover', borderRadius(size))}
        />
      )}
      <AvatarPrimitive.Fallback delayMs={src ? 200 : 0} asChild>
        {fallback}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  )
}
