import { useState } from 'react'
import * as AvatarPrimitive from '@radix-ui/react-avatar'
import { cn } from '@/lib/cn'

// 後端代抓網站的 icon（server/src/favicon.js），沒有就回 404，退回字母頭像
export function faviconSrc(siteUrl: string | null | undefined): string | null {
  if (!siteUrl) return null
  try {
    const { host } = new URL(siteUrl)
    return host ? `/api/favicon?host=${encodeURIComponent(host)}` : null
  } catch {
    return null
  }
}

function gradientFor(text: string): string {
  let hash = 0
  for (const ch of text) hash = (hash * 31 + ch.charCodeAt(0)) | 0
  const hue = Math.abs(hash) % 360
  return `linear-gradient(to top, hsl(${hue} 70% 45%) 0%, hsl(${hue} 72% 62%) 99%, hsl(${hue} 75% 80%) 100%)`
}

const borderRadius = (size: number) => {
  if (size <= 24) return 'rounded-sm'
  if (size <= 32) return 'rounded-md'
  if (size <= 48) return 'rounded-lg'
  return 'rounded-xl'
}

interface Props {
  title: string
  siteUrl: string | null | undefined
  /** feed 頻道圖（優先於 favicon，載入失敗時改用 favicon） */
  image?: string | null
  size?: number
  className?: string
  noMargin?: boolean
}

export function FeedIcon({ title, siteUrl, image, size = 20, className, noMargin }: Props) {
  // 記失敗的網址而不是布林值：換了頻道圖就會重新試
  const [failedImage, setFailedImage] = useState<string | null>(null)
  const src = image && image !== failedImage ? image : faviconSrc(siteUrl)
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
          onLoadingStatusChange={(status) => {
            if (status === 'error' && src === image) setFailedImage(src)
          }}
          className={cn('size-full object-cover', borderRadius(size))}
        />
      )}
      <AvatarPrimitive.Fallback delayMs={src ? 200 : 0} asChild>
        {fallback}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  )
}
